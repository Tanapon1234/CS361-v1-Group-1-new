"""Workload submissions (one per lecturer per round), their totals and approval history.

`actor_id` is the lecturer acting in person (CurrentLecturerIdDep); `actor` is the caller
with roles, for who may see what (app/v3/services/access.py, docs/v2/permissions.md).
"""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy.exc import IntegrityError

from app.core.exceptions import (
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
    UnauthorizedError,
)
from app.v2.models.enums import AcademicRank, ApprovalDecision, SignerRole, SubmissionStatus
from app.v2.models.lecturer import Lecturer
from app.v2.models.submission import Submission, SubmissionApproval
from app.v3.daos.evaluation_round_dao import EvaluationRoundDAO
from app.v3.daos.evidence_dao import EvidenceDAO
from app.v3.daos.lecturer_dao import LecturerDAO
from app.v3.daos.reviewer_assignment_dao import ReviewerAssignmentDAO
from app.v3.daos.submission_dao import SubmissionDAO
from app.v3.dtos.common import ListMeta, ListResponse, PageMeta, PageResponse
from app.v3.dtos.submission_dto import (
    ApprovalCreateRequest,
    ApprovalResponse,
    CategoryScore,
    EntryResponse,
    SubmissionCreateRequest,
    SubmissionDetailResponse,
    SubmissionListQuery,
    SubmissionResponse,
    SubmissionSummaryResponse,
    SubmissionTotalsResponse,
)
from app.v3.security import Actor, Role
from app.v3.services.access import (
    can_sign,
    require_owner,
    require_signer,
    require_view_submission,
    signer_departments,
)
from app.v3.services.db_errors import is_unique_violation
from app.v3.services.score_keeper import ScoreKeeper
from app.v3.services.scoring import ZERO
from app.v3.services.workflow import STEPS, owner_lock_reason
from app.v3.storage.object_storage import ObjectStorage

WITHDRAWN_COMMENT = "เจ้าของถอนใบกลับมาแก้ไข"

# lecturer.rank is free text; checked in this order ("รองศาสตราจารย์" contains "ศาสตราจารย์")
_RANK_WORDS: list[tuple[AcademicRank, tuple[str, ...]]] = [
    (AcademicRank.ASSOC_PROF, ("รองศาสตราจารย์", "รศ.", "associate professor", "assoc")),
    (AcademicRank.ASST_PROF, ("ผู้ช่วยศาสตราจารย์", "ผศ.", "assistant professor", "asst")),
    (AcademicRank.PROF, ("ศาสตราจารย์", "ศ.", "professor", "prof")),
    (AcademicRank.LECTURER, ("อาจารย์", "อ.", "lecturer")),
]


def rank_from_text(rank: str | None) -> AcademicRank:
    """Map the free-text `lecturer.rank` to the `academic_rank` enum (empty = lecturer)."""
    if rank is None or not rank.strip():
        return AcademicRank.LECTURER
    text = rank.strip().lower()
    if text in AcademicRank._value2member_map_:
        return AcademicRank(text)
    for academic_rank, words in _RANK_WORDS:
        if any(word in text for word in words):
            return academic_rank
    raise BadRequestError(f"lecturer.rank {rank!r} is not a known academic rank")


class SubmissionService:
    def __init__(
        self,
        submission_dao: SubmissionDAO,
        round_dao: EvaluationRoundDAO,
        lecturer_dao: LecturerDAO,
        evidence_dao: EvidenceDAO,
        storage: ObjectStorage,
        score_keeper: ScoreKeeper,
        assignment_dao: ReviewerAssignmentDAO,
    ) -> None:
        self.submission_dao = submission_dao
        self.round_dao = round_dao
        self.lecturer_dao = lecturer_dao
        self.evidence_dao = evidence_dao
        self.storage = storage
        self.score_keeper = score_keeper
        self.assignment_dao = assignment_dao

    # --- submissions --------------------------------------------------------------

    def list_submissions(
        self, actor: Actor, query: SubmissionListQuery
    ) -> PageResponse[SubmissionResponse]:
        # Everyone sees their own; department signers/staff their department; executive/admin
        # see all (V4: staff stopped seeing every department, #291). A plain reviewer has no
        # department-wide view here — falls through to "own submissions only" like any lecturer.
        lecturer_id, department_id = query.lecturer_id, None
        if actor.has_any(Role.EXECUTIVE):
            pass
        elif not (lecturer_id and actor.is_lecturer(lecturer_id)):
            departments = signer_departments(actor)
            if len(departments) == 1:
                department_id = next(iter(departments))
            elif actor.has_any(Role.STAFF):
                department_id = self._caller_department_id(actor)
                if department_id is None:
                    raise ForbiddenError("You have no department to view")
            elif actor.lecturer_id is None:
                raise ForbiddenError("Sign in as a lecturer")
            else:
                lecturer_id = actor.lecturer_id
        items, total = self.submission_dao.find_page(
            round_id=query.round_id,
            lecturer_id=lecturer_id,
            department_id=department_id,
            status=query.status,
            limit=query.limit,
            offset=query.offset,
        )
        return PageResponse(
            items=[SubmissionResponse.model_validate(item) for item in items],
            meta=PageMeta(total=total, limit=query.limit, offset=query.offset),
        )

    def create_submission(
        self, actor_id: UUID, actor: Actor, data: SubmissionCreateRequest
    ) -> SubmissionResponse:
        if Role.STAFF in actor.roles and Role.ADMIN not in actor.roles:
            raise ForbiddenError("เจ้าหน้าที่ดูใบภาระงานได้อย่างเดียว ไม่มีสิทธิ์สร้างใบภาระงาน")
        lecturer = self._require_actor(actor_id)
        evaluation_round = self.round_dao.get_by_id(data.round_id)
        if evaluation_round is None:
            raise BadRequestError("Evaluation round not found")
        reason = owner_lock_reason(evaluation_round, None)
        if reason:
            raise ConflictError(reason)
        if lecturer.department_id is None:
            raise BadRequestError("Set the lecturer's department before creating a submission")
        if self.submission_dao.get_by_round_and_lecturer(data.round_id, actor_id) is not None:
            raise ConflictError("You already have a submission in this round")

        submission = Submission(
            round_id=data.round_id,
            lecturer_id=actor_id,
            rank_snapshot=rank_from_text(lecturer.rank),
            department_snapshot=lecturer.department_id,
        )
        try:
            submission = self.submission_dao.add(submission)
        except IntegrityError as exc:
            if is_unique_violation(exc):
                raise ConflictError("You already have a submission in this round") from exc
            raise
        return SubmissionResponse.model_validate(submission)

    def get_submission(self, submission_id: UUID, actor: Actor) -> SubmissionDetailResponse:
        submission = self._require_viewable(submission_id, actor)
        entries = self.submission_dao.list_entries(submission_id)
        return SubmissionDetailResponse(
            **SubmissionResponse.model_validate(submission).model_dump(),
            entries=[EntryResponse.model_validate(entry) for entry in entries],
        )

    def delete_submission(self, submission_id: UUID, actor_id: UUID) -> None:
        submission = self._require_submission(submission_id)
        self._require_actor(actor_id)
        require_owner(actor_id, submission)
        if submission.status is not SubmissionStatus.DRAFT:
            raise ConflictError("Only a draft submission can be deleted")
        keys = [evidence.s3_key for evidence in self.evidence_dao.list_by_submission(submission_id)]
        self.submission_dao.delete(submission)
        for key in keys:
            self.storage.delete_object(key)

    def get_summary(self, submission_id: UUID, actor: Actor) -> SubmissionSummaryResponse:
        submission = self._require_viewable(submission_id, actor)
        rubric = self.score_keeper.rubric_of(submission)
        totals = self.score_keeper.totals(submission, rubric)
        version = rubric.version
        return SubmissionSummaryResponse(
            submission_id=submission.id,
            status=submission.status,
            categories=[
                CategoryScore(
                    category_id=category.id,
                    code=category.code,
                    name_th=category.name_th,
                    cap=category.cap,
                    raw_score=totals.categories.get(category.id, (ZERO, ZERO))[0],
                    capped_score=totals.categories.get(category.id, (ZERO, ZERO))[1],
                )
                for category in rubric.categories
            ],
            raw_total=totals.raw_total,
            capped_total=totals.capped_total,
            overall_cap=version.overall_cap,
            teaching_credits=totals.teaching_credits,
            min_teaching_credits=version.min_teaching_credits,
            min_required=version.min_required,
            meets_min_teaching_credits=totals.teaching_credits >= version.min_teaching_credits,
            meets_min_required=totals.capped_total >= version.min_required,
            pending_assessments=self.score_keeper.pending_assessments(submission.id, rubric),
        )

    def get_totals(self, submission_id: UUID, actor: Actor) -> SubmissionTotalsResponse:
        submission = self._require_viewable(submission_id, actor)
        frozen = {t.category_id: t for t in self.submission_dao.list_category_totals(submission_id)}
        if not frozen:
            raise ConflictError("The submission has not been sent yet; use /summary")
        rubric = self.score_keeper.rubric_of(submission)
        categories = [
            CategoryScore(
                category_id=category.id,
                code=category.code,
                name_th=category.name_th,
                cap=category.cap,
                raw_score=frozen[category.id].raw_score,
                capped_score=frozen[category.id].capped_score,
            )
            for category in rubric.categories
            if category.id in frozen
        ]
        return SubmissionTotalsResponse(
            submission_id=submission.id,
            status=submission.status,
            submitted_at=submission.submitted_at,
            categories=categories,
            raw_total=sum((c.raw_score for c in categories), ZERO),
            capped_total=min(
                sum((c.capped_score for c in categories), ZERO), rubric.version.overall_cap
            ),
        )

    def get_pdf(self, submission_id: UUID, actor: Actor) -> bytes:
        self._require_viewable(submission_id, actor)
        # The paper form's layout and a Thai font are not in the repo yet.
        raise NotImplementedError  # TODO: render the official form as PDF

    # --- approvals ----------------------------------------------------------------

    def list_approvals(self, submission_id: UUID, actor: Actor) -> ListResponse[ApprovalResponse]:
        self._require_viewable(submission_id, actor)
        items = [
            ApprovalResponse.model_validate(approval)
            for approval in self.submission_dao.list_approvals(submission_id)
        ]
        return ListResponse(items=items, meta=ListMeta(count=len(items)))

    def create_approval(
        self, submission_id: UUID, actor: Actor, data: ApprovalCreateRequest
    ) -> ApprovalResponse:
        submission = self._require_submission(submission_id)
        if actor.lecturer_id is None:
            raise UnauthorizedError("Sign in as a lecturer: signatures are personal")
        actor_id = actor.lecturer_id
        self._require_actor(actor_id)
        step = STEPS.get(submission.status)
        if step is None:
            raise ConflictError(f"A {submission.status} submission cannot change any more")
        evaluation_round = self.round_dao.get_by_id(submission.round_id)
        if evaluation_round is not None and not evaluation_round.is_open:
            raise ConflictError("The evaluation round is closed: the sheet is view only")
        # The owner may pull a sent submission back while nobody has accepted it yet: it goes
        # to `returned`, signed as the performer, and the owner edits and sends it again
        withdraws = (
            data.decision is ApprovalDecision.RETURNED
            and submission.status is SubmissionStatus.SUBMITTED
            and can_sign(actor, submission, SignerRole.PERFORMER)
        )
        signing_role = SignerRole.PERFORMER if withdraws else step.role
        # Sending a draft or pulling a sent sheet back is the owner's work: it stops at the
        # deadline. Re-sending a returned sheet does not (owner_lock_reason).
        if signing_role is SignerRole.PERFORMER:
            reason = owner_lock_reason(evaluation_round, submission.status)
            if reason:
                raise ConflictError(reason)
        if not withdraws:
            self._require_step_signer(actor, submission, step.role)

        changes: dict[str, object] = {}
        if data.decision is ApprovalDecision.RETURNED:
            if not step.can_return:
                raise ConflictError(f"A {submission.status} submission cannot be returned")
            if not data.comment and not withdraws:
                raise BadRequestError("Say why the submission is returned (comment)")
            changes["status"] = SubmissionStatus.RETURNED
        else:
            changes["status"] = step.on_approve
            if submission.status is SubmissionStatus.ASSESSING:
                rubric = self.score_keeper.rubric_of(submission)
                pending = self.score_keeper.pending_assessments(submission.id, rubric)
                if pending:
                    raise ConflictError(f"{pending} entries still wait for an assessor")
            if step.on_approve is SubmissionStatus.SUBMITTED:
                owner = self._require_lecturer(submission.lecturer_id)
                if owner.department_id is None:
                    raise BadRequestError("Set the lecturer's department before sending")
                changes |= {
                    "rank_snapshot": rank_from_text(owner.rank),
                    "department_snapshot": owner.department_id,
                    "submitted_at": datetime.now(UTC),
                }

        approval = self.submission_dao.add(
            SubmissionApproval(
                submission_id=submission.id,
                signer_id=actor_id,
                role=signing_role,
                decision=data.decision,
                comment=data.comment or (WITHDRAWN_COMMENT if withdraws else None),
            )
        )
        submission = self.submission_dao.update(submission, changes)
        if changes["status"] is SubmissionStatus.SUBMITTED:
            rubric = self.score_keeper.rubric_of(submission)
            self.score_keeper.refresh(submission, rubric, freeze=True)
        return ApprovalResponse.model_validate(approval)

    # --- helpers ------------------------------------------------------------------

    def _require_step_signer(self, actor: Actor, submission: Submission, role: SignerRole) -> None:
        """The reviewer signs the first step. When nobody is assigned to this lecturer in this
        round (or the assignment has expired), the department head may sign it instead, so a
        sheet is never stuck; never on their own sheet."""
        if role is SignerRole.REVIEWER and not can_sign(actor, submission, role):
            is_head = can_sign(actor, submission, SignerRole.DEPT_CHAIR)
            if (
                is_head
                and not actor.is_lecturer(submission.lecturer_id)
                and not self.assignment_dao.has_reviewer(
                    submission.lecturer_id, submission.round_id
                )
            ):
                return
        require_signer(actor, submission, role)

    def _require_submission(self, submission_id: UUID) -> Submission:
        submission = self.submission_dao.get_by_id(submission_id)
        if submission is None:
            raise NotFoundError("Submission not found")
        return submission

    def _require_viewable(self, submission_id: UUID, actor: Actor) -> Submission:
        submission = self._require_submission(submission_id)
        require_view_submission(actor, submission)
        return submission

    def _require_lecturer(self, lecturer_id: UUID) -> Lecturer:
        lecturer = self.lecturer_dao.get_by_id(lecturer_id)
        if lecturer is None:
            raise NotFoundError("Lecturer not found")
        return lecturer

    def _require_actor(self, actor_id: UUID) -> Lecturer:
        lecturer = self.lecturer_dao.get_by_id(actor_id)
        if lecturer is None or not lecturer.is_active:
            raise UnauthorizedError("Unknown or inactive lecturer")
        return lecturer

    def _caller_department_id(self, actor: Actor) -> int | None:
        if actor.lecturer_id is None:
            return None
        lecturer = self.lecturer_dao.get_by_id(actor.lecturer_id)
        return lecturer.department_id if lecturer is not None else None

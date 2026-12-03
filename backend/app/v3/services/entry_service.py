"""Lines of a submission (submission_entry). The server always computes `score`; the
client never sends it, so the formula lives in one place (app/v3/services/scoring.py).
"""

from collections.abc import Callable, Mapping
from typing import Any
from uuid import UUID

from sqlalchemy.exc import IntegrityError

from app.core.exceptions import (
    BadRequestError,
    ConflictError,
    NotFoundError,
    PreconditionFailedError,
    UnauthorizedError,
)
from app.v2.models.rubric import RubricItem
from app.v2.models.submission import Submission, SubmissionEntry
from app.v3.daos.evaluation_round_dao import EvaluationRoundDAO
from app.v3.daos.evidence_dao import EvidenceDAO
from app.v3.daos.lecturer_dao import LecturerDAO
from app.v3.daos.publication_dao import PublicationDAO
from app.v3.daos.rubric_dao import RubricDAO
from app.v3.daos.submission_dao import SubmissionDAO
from app.v3.daos.teaching_offering_dao import TeachingOfferingDAO
from app.v3.dtos.common import ListMeta, ListResponse
from app.v3.dtos.submission_dto import (
    EntryCreateRequest,
    EntryListQuery,
    EntryResponse,
    EntryUpdateRequest,
    entry_etag,
)
from app.v3.security import Actor, Role
from app.v3.services.access import require_owner, require_view_submission
from app.v3.services.db_errors import is_unique_violation
from app.v3.services.score_keeper import Rubric, ScoreKeeper
from app.v3.services.scoring import ENTRY_COLUMNS, validate_entry
from app.v3.services.workflow import EDITABLE_STATUSES, owner_lock_reason
from app.v3.storage.object_storage import ObjectStorage


class EntryService:
    def __init__(
        self,
        submission_dao: SubmissionDAO,
        rubric_dao: RubricDAO,
        lecturer_dao: LecturerDAO,
        evidence_dao: EvidenceDAO,
        storage: ObjectStorage,
        score_keeper: ScoreKeeper,
        publication_dao: PublicationDAO,
        teaching_offering_dao: TeachingOfferingDAO,
        round_dao: EvaluationRoundDAO,
    ) -> None:
        self.submission_dao = submission_dao
        self.rubric_dao = rubric_dao
        self.lecturer_dao = lecturer_dao
        self.evidence_dao = evidence_dao
        self.storage = storage
        self.score_keeper = score_keeper
        self.publication_dao = publication_dao
        self.teaching_offering_dao = teaching_offering_dao
        self.round_dao = round_dao

    def list_entries(
        self, submission_id: UUID, actor: Actor, query: EntryListQuery
    ) -> ListResponse[EntryResponse]:
        submission = self._require_submission(submission_id)
        require_view_submission(actor, submission)
        section_id = None
        if query.section is not None:
            version_id = self.score_keeper.rubric_of(submission).version.id
            section = self.rubric_dao.get_section_by_code(version_id, query.section)
            if section is None:
                raise BadRequestError(f"Section {query.section} is not in this rubric")
            section_id = section.id
        items = [
            EntryResponse.model_validate(entry)
            for entry in self.submission_dao.list_entries(submission_id, section_id=section_id)
        ]
        return ListResponse(items=items, meta=ListMeta(count=len(items)))

    def create_entry(
        self, submission_id: UUID, actor: Actor, data: EntryCreateRequest
    ) -> EntryResponse:
        submission = self._require_editable(self._require_submission(submission_id), actor)
        rubric = self.score_keeper.rubric_of(submission)
        values = data.model_dump()
        item = self._check(submission, rubric, values, entry_id=None)
        self._check_publication(submission, values.get("publication_id"))
        self._check_teaching_offering(submission, values.get("teaching_offering_id"), None)

        entry = SubmissionEntry(
            submission_id=submission_id,
            entered_by=actor.lecturer_id,
            confirmed_by_owner=actor.is_lecturer(submission.lecturer_id),
            **values,
        )
        result = self.score_keeper.score(entry, item, rubric)
        entry.weight_applied, entry.score = result.weight_applied, result.score
        entry = self._save(lambda: self.submission_dao.add(entry))
        self.score_keeper.refresh(submission, rubric, freeze=False)
        return EntryResponse.model_validate(entry)

    def get_entry(self, entry_id: UUID, actor: Actor) -> EntryResponse:
        entry = self._require_entry(entry_id)
        require_view_submission(actor, self._require_submission(entry.submission_id))
        return EntryResponse.model_validate(entry)

    def update_entry(
        self, entry_id: UUID, actor: Actor, data: EntryUpdateRequest, if_match: str | None
    ) -> EntryResponse:
        entry = self._require_entry(entry_id)
        if if_match is not None and if_match != entry_etag(EntryResponse.model_validate(entry)):
            raise PreconditionFailedError("The entry was changed by someone else; reload it")
        submission = self._require_editable(self._require_submission(entry.submission_id), actor)
        rubric = self.score_keeper.rubric_of(submission)
        values = data.model_dump(exclude_unset=True)
        merged = entry.model_dump() | values
        item = self._check(submission, rubric, merged, entry_id=entry.id)
        if "publication_id" in values:
            self._check_publication(submission, values["publication_id"])
        if "teaching_offering_id" in values:
            self._check_teaching_offering(submission, values["teaching_offering_id"], entry.id)

        result = self.score_keeper.score(SubmissionEntry.model_validate(merged), item, rubric)
        values |= {"weight_applied": result.weight_applied, "score": result.score}
        # A change by anyone but the owner (staff drafting on their behalf) needs the
        # owner's confirmation again, even if it was confirmed before
        values["confirmed_by_owner"] = actor.is_lecturer(submission.lecturer_id)
        entry = self._save(lambda: self.submission_dao.update(entry, values))
        self.score_keeper.refresh(submission, rubric, freeze=False)
        return EntryResponse.model_validate(entry)

    def confirm_entry(self, entry_id: UUID, actor: Actor) -> EntryResponse:
        """Only the owner confirms a staff-drafted entry; staff cannot confirm their own draft."""
        entry = self._require_entry(entry_id)
        submission = self._require_submission(entry.submission_id)
        require_owner(actor.lecturer_id, submission)
        if submission.status not in EDITABLE_STATUSES:
            raise ConflictError(f"The submission is {submission.status} and can no longer change")
        self._require_round_takes_work(submission)
        entry = self.submission_dao.update(entry, {"confirmed_by_owner": True})
        return EntryResponse.model_validate(entry)

    def delete_entry(self, entry_id: UUID, actor: Actor) -> None:
        entry = self._require_entry(entry_id)
        submission = self._require_editable(self._require_submission(entry.submission_id), actor)
        keys = [evidence.s3_key for evidence in self.evidence_dao.list_by_entry(entry_id)]
        self.submission_dao.delete(entry)
        self.score_keeper.refresh(submission, self.score_keeper.rubric_of(submission), freeze=False)
        for key in keys:
            self.storage.delete_object(key)

    # --- helpers ------------------------------------------------------------------

    def _check(
        self,
        submission: Submission,
        rubric: Rubric,
        values: Mapping[str, Any],
        *,
        entry_id: UUID | None,
    ) -> RubricItem:
        """The item exists in this submission's rubric and the values fit it."""
        item = rubric.items.get(values["item_id"])
        if item is None:
            raise BadRequestError("item_id is not an item of this round's rubric")
        if not item.is_active:
            raise BadRequestError("This item is no longer in use")

        errors = validate_entry(
            item,
            student_count=values.get("student_count"),
            participation_pct=values["participation_pct"],
            details=values.get("details"),
            columns={name: values.get(name) for name in ENTRY_COLUMNS},
        )
        if errors:
            raise BadRequestError("; ".join(errors))

        if item.once_per_round and self.submission_dao.count_entries(
            submission.id, item_id=item.id, exclude_entry_id=entry_id
        ):
            raise BadRequestError("This item can be claimed only once per round")
        section = next(s for s in rubric.sections if s.id == item.section_id)
        if section.max_entries is not None and (
            self.submission_dao.count_entries(
                submission.id, section_id=section.id, exclude_entry_id=entry_id
            )
            >= section.max_entries
        ):
            raise BadRequestError(
                f"Section {section.code} allows at most {section.max_entries} entries"
            )
        return item

    def _check_publication(self, submission: Submission, publication_id: int | None) -> None:
        """A line may claim only a publication the sheet's owner is an author of."""
        if publication_id is None:
            return
        if self.publication_dao.get_by_id(publication_id) is None:
            raise BadRequestError("publication_id is not a publication")
        if submission.lecturer_id not in self.publication_dao.get_author_ids(publication_id):
            raise BadRequestError("You can only claim a publication you are an author of")

    def _check_teaching_offering(
        self, submission: Submission, offering_id: UUID | None, entry_id: UUID | None
    ) -> None:
        """A line may claim only a confirmed offering of the sheet's owner, taught in the
        round's academic year, that no other line claims."""
        if offering_id is None:
            return
        offering = self.teaching_offering_dao.get_by_id(offering_id)
        if offering is None:
            raise BadRequestError("teaching_offering_id is not a teaching offering")
        if offering.lecturer_id != submission.lecturer_id:
            raise BadRequestError("You can only claim a course you taught yourself")
        if not offering.confirmed_by_owner:
            raise BadRequestError(
                "The lecturer must confirm this offering before it can be claimed"
            )
        evaluation_round = self.round_dao.get_by_id(submission.round_id)
        if (
            evaluation_round is not None
            and offering.academic_year != evaluation_round.academic_year
        ):
            raise BadRequestError(
                f"This offering is in academic year {offering.academic_year}, "
                f"not the round's {evaluation_round.academic_year}"
            )
        if (
            self.teaching_offering_dao.get_claiming_entry(offering_id, exclude_entry_id=entry_id)
            is not None
        ):
            raise ConflictError("This offering is already claimed by another line")

    @staticmethod
    def _save[T](write: Callable[[], T]) -> T:
        """A claim race the check above missed ends at the unique index: still a 409."""
        try:
            return write()
        except IntegrityError as exc:
            if is_unique_violation(exc):
                raise ConflictError("This offering is already claimed by another line") from exc
            raise

    def _require_submission(self, submission_id: UUID) -> Submission:
        submission = self.submission_dao.get_by_id(submission_id)
        if submission is None:
            raise NotFoundError("Submission not found")
        return submission

    def _require_entry(self, entry_id: UUID) -> SubmissionEntry:
        entry = self.submission_dao.get_entry(entry_id)
        if entry is None:
            raise NotFoundError("Entry not found")
        return entry

    def _require_editable(self, submission: Submission, actor: Actor) -> Submission:
        if actor.lecturer_id is None:
            raise UnauthorizedError("Sign in as a lecturer")
        caller = self.lecturer_dao.get_by_id(actor.lecturer_id)
        if caller is None or not caller.is_active:
            raise UnauthorizedError("Unknown or inactive lecturer")
        # V4 #292: staff may draft entries for a lecturer in their own department, pending
        # that lecturer's confirmation
        is_staff_in_department = (
            actor.has_any(Role.STAFF) and caller.department_id == submission.department_snapshot
        )
        if not actor.is_lecturer(submission.lecturer_id) and not is_staff_in_department:
            require_owner(actor.lecturer_id, submission)
        if submission.status not in EDITABLE_STATUSES:
            raise ConflictError(f"The submission is {submission.status} and can no longer change")
        self._require_round_takes_work(submission)
        return submission

    def _require_round_takes_work(self, submission: Submission) -> None:
        """Entries change only while the round takes work (workflow.owner_lock_reason)"""
        reason = owner_lock_reason(self.round_dao.get_by_id(submission.round_id), submission.status)
        if reason:
            raise ConflictError(reason)

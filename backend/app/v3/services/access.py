"""Checks of docs/v2/permissions.md that need data, so they cannot live in ROUTE_RULES."""

from uuid import UUID

from app.core.exceptions import ForbiddenError
from app.v2.models.enums import AccountKind, PositionCode, SignerRole, SubmissionStatus
from app.v2.models.lecturer import Lecturer
from app.v2.models.submission import Submission
from app.v3.permissions import DEPARTMENT_SIGNERS
from app.v3.security import Actor, Role

_SIGNER_LABEL = {
    SignerRole.PERFORMER: "owner of the submission",
    SignerRole.RECEIVER: "faculty staff (staff role)",
    SignerRole.REVIEWER: "reviewer assigned to this lecturer in this round",
    SignerRole.DEPT_CHAIR: "chair of the submission's department",
    SignerRole.DEPT_COMMITTEE: "a committee member of the submission's department",
}


def signer_departments(actor: Actor) -> frozenset[int]:
    """Departments whose submissions the caller sees as dept chair / committee."""
    return actor.department_ids_with(*DEPARTMENT_SIGNERS)


def can_view_submission(actor: Actor, submission: Submission) -> bool:
    return (
        actor.is_lecturer(submission.lecturer_id)
        # staff read their own department's sheets only (#399)
        or actor.sees_department(submission.department_snapshot)
        or submission.department_snapshot in signer_departments(actor)
        # a reviewer reads the sheets of the lecturers assigned to them, in the assigned round,
        # once the lecturer has submitted: a draft is still the owner's own work
        or (
            submission.status is not SubmissionStatus.DRAFT
            and (submission.lecturer_id, submission.round_id) in actor.reviewing
        )
    )


def require_view_submission(actor: Actor, submission: Submission) -> None:
    if not can_view_submission(actor, submission):
        raise ForbiddenError("You may not see this submission")


def is_lecturer_account(lecturer: Lecturer | None) -> bool:
    """A lecturer, not a staff account (018): only lecturers hold positions, review, author
    publications, teach or own a sheet."""
    return lecturer is not None and lecturer.kind == AccountKind.LECTURER


def require_owner(actor_id: UUID, submission: Submission) -> None:
    if submission.lecturer_id != actor_id:
        raise ForbiddenError("Only the owner can change this submission")


def require_department_view(
    actor: Actor, department_id: int | None, caller_department_id: int | None
) -> int | None:
    """Department to filter a list by: any (or the asked one) for executive/admin; a
    department signer or staff only ever gets their own department (V4: staff stopped
    being able to see every department's data, #291). A plain reviewer has no
    department-wide view at all here — see `app.v2.security.VIEW_ALL_ROLES`."""
    if actor.has_any(Role.EXECUTIVE):  # admin counts as every role (Actor.has_any)
        return department_id
    allowed = signer_departments(actor)
    if department_id is not None and department_id in allowed:
        return department_id
    if actor.has_any(Role.STAFF):
        if caller_department_id is None:
            raise ForbiddenError("You have no department to view")
        if department_id is not None and department_id != caller_department_id:
            raise ForbiddenError("You may only see your own department")
        return caller_department_id
    if department_id is None and len(allowed) == 1:
        return next(iter(allowed))
    if department_id is None or department_id not in allowed:
        raise ForbiddenError("Choose a department where you are chair or committee (department_id)")
    return department_id


def require_department_report_access(
    actor: Actor, department_id: int, caller_department_id: int | None
) -> None:
    """V4 department report (FR8): executive/admin see every department; staff and
    department signers see only their own department, not every one. A plain reviewer
    has no access to this report at all."""
    if actor.has_any(Role.EXECUTIVE):  # admin counts as every role (Actor.has_any)
        return
    if department_id in signer_departments(actor):
        return
    if actor.has_any(Role.STAFF) and caller_department_id == department_id:
        return
    raise ForbiddenError("You may only see the report of your own department")


def can_sign(actor: Actor, submission: Submission, role: SignerRole) -> bool:
    """Signatures are personal: admin does not stand in for the owner or a position holder."""
    department = submission.department_snapshot
    match role:
        case SignerRole.PERFORMER:
            return actor.is_lecturer(submission.lecturer_id)
        case SignerRole.RECEIVER:
            # staff of the sheet's department (#399); admin counts as staff
            return Role.ADMIN in actor.roles or (
                Role.STAFF in actor.roles and actor.department_id == department
            )
        case SignerRole.REVIEWER:
            return (submission.lecturer_id, submission.round_id) in actor.reviewing
        case SignerRole.DEPT_CHAIR:
            return actor.holds(PositionCode.DEPT_CHAIR, department)
        case SignerRole.DEPT_COMMITTEE:
            return actor.holds(PositionCode.DEPT_COMMITTEE, department)
    return False


def require_signer(actor: Actor, submission: Submission, role: SignerRole) -> None:
    if not can_sign(actor, submission, role):
        raise ForbiddenError(f"This step is signed by the {_SIGNER_LABEL[role]}")

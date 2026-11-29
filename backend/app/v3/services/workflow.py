"""Who signs a submission at each status, and where it goes next.

Every change of status is one row in `submission_approval` (append-only). The signer's
role comes from the current status, never from the request body.

    draft / returned  --performer (owner) sends---------->  submitted
    submitted         --reviewer forwards to the head---->  assessing
    assessing         --dept_chair checks, sends on------>  sent_to_faculty

The reviewer is the lecturer assigned to the owner in that round (reviewer_assignment). If
nobody is assigned, the department head may sign the first step (SubmissionService), so a
sheet is never stuck. Staff and the committee are not part of the flow.

From submitted onwards the signer may return it instead (status -> returned), and the
owner fixes the entries and sends it again. While it is still `submitted` (nobody has
signed it) the owner may also pull it back to `returned` (SubmissionService.create_approval).
Change this table to change the workflow.
Who may sign each role: app/v3/services/access.py (can_sign).
"""

from dataclasses import dataclass
from datetime import UTC, datetime

from app.v2.models.enums import SignerRole, SubmissionStatus
from app.v2.models.submission import EvaluationRound


@dataclass(frozen=True, slots=True)
class Step:
    role: SignerRole
    on_approve: SubmissionStatus
    can_return: bool


STEPS: dict[SubmissionStatus, Step] = {
    SubmissionStatus.DRAFT: Step(SignerRole.PERFORMER, SubmissionStatus.SUBMITTED, False),
    SubmissionStatus.RETURNED: Step(SignerRole.PERFORMER, SubmissionStatus.SUBMITTED, False),
    SubmissionStatus.SUBMITTED: Step(SignerRole.REVIEWER, SubmissionStatus.ASSESSING, True),
    SubmissionStatus.ASSESSING: Step(SignerRole.DEPT_CHAIR, SubmissionStatus.SENT_TO_FACULTY, True),
}

# The owner may add, change or delete entries and evidence only in these statuses
# (the database trigger from 003/004 enforces the same rule for entries).
EDITABLE_STATUSES = frozenset({SubmissionStatus.DRAFT, SubmissionStatus.RETURNED})


ROUND_CLOSED = "รอบนี้ปิดแล้ว กรอกหรือแก้ใบภาระงานไม่ได้"
ROUND_PAST_DUE = "เลยกำหนดส่งของรอบนี้แล้ว กรอกหรือแก้ใบภาระงานไม่ได้"


def owner_lock_reason(
    evaluation_round: EvaluationRound | None,
    status: SubmissionStatus | None,
    now: datetime | None = None,
) -> str | None:
    """Why the owner (or staff for them) may no longer create, fill or send a sheet, or None.

    A round takes work while it is open and before `submit_due_at`. After the deadline a sheet
    the department sent back (`returned`) may still be fixed and re-sent while the round is open,
    so a return late in the round never leaves the sheet stuck. `status` is None when the sheet
    does not exist yet. Reviewers and the head are not bound by the deadline.
    """
    if evaluation_round is None:
        return None
    if not evaluation_round.is_open:
        return ROUND_CLOSED
    due = evaluation_round.submit_due_at
    if due is None or status is SubmissionStatus.RETURNED:
        return None
    if due.tzinfo is None:
        due = due.replace(tzinfo=UTC)
    return ROUND_PAST_DUE if (now or datetime.now(UTC)) >= due else None

"""Entry and assessment rules with mocked DAOs."""

from datetime import UTC, date, datetime
from decimal import Decimal
from unittest.mock import MagicMock, create_autospec
from uuid import uuid4

import pytest

from app.core.exceptions import BadRequestError, ConflictError, ForbiddenError
from app.v2.models.enums import (
    AcademicRank,
    AssessmentAgg,
    PositionCode,
    QuantityUnit,
    RangeBasis,
    SubmissionStatus,
    WeightMode,
)
from app.v2.models.lecturer import Lecturer
from app.v2.models.member_position import MemberPosition
from app.v2.models.rubric import RubricItem, RubricSection, RubricVersion
from app.v2.models.submission import (
    EntryAssessment,
    EvaluationRound,
    Submission,
    SubmissionEntry,
)
from app.v2.models.teaching_offering import TeachingOffering
from app.v3.daos.assessment_dao import AssessmentDAO
from app.v3.daos.evaluation_round_dao import EvaluationRoundDAO
from app.v3.daos.evidence_dao import EvidenceDAO
from app.v3.daos.lecturer_dao import LecturerDAO
from app.v3.daos.member_position_dao import MemberPositionDAO
from app.v3.daos.publication_dao import PublicationDAO
from app.v3.daos.rubric_dao import RubricDAO
from app.v3.daos.submission_dao import SubmissionDAO
from app.v3.daos.teaching_offering_dao import TeachingOfferingDAO
from app.v3.dtos.assessment_dto import AssessmentPutRequest
from app.v3.dtos.submission_dto import EntryCreateRequest
from app.v3.security import Actor, Role
from app.v3.services.assessment_service import AssessmentService
from app.v3.services.entry_service import EntryService
from app.v3.services.score_keeper import Rubric, ScoreKeeper
from app.v3.services.scoring import EntryScore
from app.v3.storage.object_storage import ObjectStorage

ACTOR = Lecturer(name_th="ผู้ใช้", email="u@x.th")
CALLER = Actor(ACTOR.lecturer_id, frozenset({Role.LECTURER}))
FIXED = RubricItem(id=1, section_id=1, label_th="x", weight=Decimal(1), unit=QuantityUnit.TOPIC)
RANGED = RubricItem(
    id=2,
    section_id=1,
    label_th="หัวหน้าสาขา",
    weight_mode=WeightMode.RANGED,
    weight_min=Decimal(1),
    weight_max=Decimal(2),
    range_basis=RangeBasis.WEIGHT,
    assessor_position=PositionCode.EXEC_COMMITTEE,
    assessment_agg=AssessmentAgg.SINGLE,
    unit=QuantityUnit.TERM,
)
SECTION = RubricSection(id=1, category_id=1, code="1.4", name_th="x", max_entries=2, sort_order=1)
RUBRIC = Rubric(
    version=RubricVersion(id=1, code="v1"),
    categories=[],
    sections=[SECTION],
    items={1: FIXED, 2: RANGED},
)


def submission(status: SubmissionStatus, owner: Lecturer | None = None) -> Submission:
    return Submission(
        round_id=1,
        lecturer_id=(owner or Lecturer(name_th="เจ้าของ", email="o@x.th")).lecturer_id,
        status=status,
        rank_snapshot=AcademicRank.LECTURER,
        department_snapshot=1,
    )


@pytest.fixture
def mocks() -> dict[str, MagicMock]:
    keeper = create_autospec(ScoreKeeper, instance=True)
    keeper.rubric_of.return_value = RUBRIC
    keeper.score.return_value = EntryScore(Decimal(1), Decimal(200))
    lecturer_dao = create_autospec(LecturerDAO, instance=True)
    lecturer_dao.get_by_id.return_value = ACTOR
    submission_dao = create_autospec(SubmissionDAO, instance=True)
    submission_dao.add.side_effect = lambda entity: entity
    round_dao = create_autospec(EvaluationRoundDAO, instance=True)
    # An open round without a deadline unless a test says otherwise
    round_dao.get_by_id.return_value = EvaluationRound(id=1, academic_year=2567, is_open=True)
    return {
        "submission": submission_dao,
        "lecturer": lecturer_dao,
        "assessment": create_autospec(AssessmentDAO, instance=True),
        "position": create_autospec(MemberPositionDAO, instance=True),
        "keeper": keeper,
        "publication": create_autospec(PublicationDAO, instance=True),
        "offering": create_autospec(TeachingOfferingDAO, instance=True),
        "round": round_dao,
    }


@pytest.fixture
def entries(mocks: dict[str, MagicMock]) -> EntryService:
    return EntryService(
        mocks["submission"],
        create_autospec(RubricDAO, instance=True),
        mocks["lecturer"],
        create_autospec(EvidenceDAO, instance=True),
        create_autospec(ObjectStorage, instance=True),
        mocks["keeper"],
        mocks["publication"],
        mocks["offering"],
        mocks["round"],
    )


@pytest.fixture
def assessments(mocks: dict[str, MagicMock]) -> AssessmentService:
    return AssessmentService(
        mocks["assessment"],
        mocks["submission"],
        mocks["position"],
        mocks["lecturer"],
        mocks["keeper"],
    )


def test_entry_gets_the_server_score_and_refreshes_totals(
    entries: EntryService, mocks: dict[str, MagicMock]
) -> None:
    mocks["submission"].get_by_id.return_value = submission(SubmissionStatus.DRAFT, ACTOR)
    mocks["submission"].count_entries.return_value = 0

    result = entries.create_entry(uuid4(), CALLER, EntryCreateRequest(item_id=1))

    assert result.score == Decimal(200)
    mocks["keeper"].refresh.assert_called_once()


def test_entries_of_a_sent_submission_are_locked(
    entries: EntryService, mocks: dict[str, MagicMock]
) -> None:
    mocks["submission"].get_by_id.return_value = submission(SubmissionStatus.SUBMITTED, ACTOR)

    with pytest.raises(ConflictError):
        entries.create_entry(uuid4(), CALLER, EntryCreateRequest(item_id=1))
    mocks["submission"].add.assert_not_called()


def test_entry_item_must_belong_to_the_round_rubric(
    entries: EntryService, mocks: dict[str, MagicMock]
) -> None:
    mocks["submission"].get_by_id.return_value = submission(SubmissionStatus.DRAFT, ACTOR)

    with pytest.raises(BadRequestError, match="item_id"):
        entries.create_entry(uuid4(), CALLER, EntryCreateRequest(item_id=99))


def test_section_max_entries_is_enforced(
    entries: EntryService, mocks: dict[str, MagicMock]
) -> None:
    mocks["submission"].get_by_id.return_value = submission(SubmissionStatus.DRAFT, ACTOR)
    mocks["submission"].count_entries.return_value = 2

    with pytest.raises(BadRequestError, match="at most 2"):
        entries.create_entry(uuid4(), CALLER, EntryCreateRequest(item_id=1))


def test_only_the_owner_adds_entries(entries: EntryService, mocks: dict[str, MagicMock]) -> None:
    mocks["submission"].get_by_id.return_value = submission(SubmissionStatus.DRAFT)

    with pytest.raises(ForbiddenError, match="owner"):
        entries.create_entry(uuid4(), CALLER, EntryCreateRequest(item_id=1))
    mocks["submission"].add.assert_not_called()


# --- staff drafting on behalf of a lecturer (V4 #292) -------------------------------

STAFF_SAME_DEPT = Lecturer(name_th="จนท", email="staff@x.th", department_id=1)
STAFF_OTHER_DEPT = Lecturer(name_th="จนท2", email="staff2@x.th", department_id=2)
STAFF_CALLER = Actor(STAFF_SAME_DEPT.lecturer_id, frozenset({Role.STAFF}))
OTHER_DEPT_STAFF_CALLER = Actor(STAFF_OTHER_DEPT.lecturer_id, frozenset({Role.STAFF}))


def test_owner_entry_is_confirmed_by_default(
    entries: EntryService, mocks: dict[str, MagicMock]
) -> None:
    mocks["submission"].get_by_id.return_value = submission(SubmissionStatus.DRAFT, ACTOR)
    mocks["submission"].count_entries.return_value = 0

    result = entries.create_entry(uuid4(), CALLER, EntryCreateRequest(item_id=1))

    assert result.entered_by == ACTOR.lecturer_id
    assert result.confirmed_by_owner is True


def test_staff_in_the_same_department_no_longer_drafts_an_entry(
    entries: EntryService, mocks: dict[str, MagicMock]
) -> None:
    """#399: staff only read sheets; the owner alone adds lines (V4 #292 drafting is gone)."""
    mocks["submission"].get_by_id.return_value = submission(SubmissionStatus.DRAFT, ACTOR)
    mocks["submission"].count_entries.return_value = 0
    mocks["lecturer"].get_by_id.return_value = STAFF_SAME_DEPT

    with pytest.raises(ForbiddenError, match="owner"):
        entries.create_entry(uuid4(), STAFF_CALLER, EntryCreateRequest(item_id=1))
    mocks["submission"].add.assert_not_called()


def test_staff_in_another_department_cannot_draft_an_entry(
    entries: EntryService, mocks: dict[str, MagicMock]
) -> None:
    mocks["submission"].get_by_id.return_value = submission(SubmissionStatus.DRAFT, ACTOR)
    mocks["lecturer"].get_by_id.return_value = STAFF_OTHER_DEPT

    with pytest.raises(ForbiddenError, match="owner"):
        entries.create_entry(uuid4(), OTHER_DEPT_STAFF_CALLER, EntryCreateRequest(item_id=1))
    mocks["submission"].add.assert_not_called()


def test_only_the_owner_confirms_a_staff_drafted_entry(
    entries: EntryService, mocks: dict[str, MagicMock]
) -> None:
    entry = SubmissionEntry(
        submission_id=uuid4(),
        item_id=1,
        entered_by=STAFF_SAME_DEPT.lecturer_id,
        confirmed_by_owner=False,
    )
    mocks["submission"].get_entry.return_value = entry
    mocks["submission"].get_by_id.return_value = submission(SubmissionStatus.DRAFT, ACTOR)
    mocks["submission"].update.side_effect = lambda row, values: row.sqlmodel_update(values) or row

    with pytest.raises(ForbiddenError, match="owner"):
        entries.confirm_entry(entry.id, STAFF_CALLER)

    result = entries.confirm_entry(entry.id, CALLER)
    assert result.confirmed_by_owner is True


def ranged_entry(mocks: dict[str, MagicMock], status: SubmissionStatus) -> SubmissionEntry:
    entry = SubmissionEntry(submission_id=uuid4(), item_id=2)
    mocks["submission"].get_entry.return_value = entry
    mocks["submission"].get_by_id.return_value = submission(status)
    return entry


def test_assessor_needs_the_item_position(
    assessments: AssessmentService, mocks: dict[str, MagicMock]
) -> None:
    entry = ranged_entry(mocks, SubmissionStatus.ASSESSING)
    mocks["position"].list_active.return_value = [
        MemberPosition(
            lecturer_id=ACTOR.lecturer_id,
            position=PositionCode.DEPT_CHAIR,
            department_id=1,
            start_date=date(2024, 1, 1),
        )
    ]

    with pytest.raises(ForbiddenError, match="exec_committee"):
        assessments.put_my_assessment(
            entry.id, ACTOR.lecturer_id, AssessmentPutRequest(value_given=Decimal("1.5"))
        )


def test_owner_cannot_assess_own_submission(
    assessments: AssessmentService, mocks: dict[str, MagicMock]
) -> None:
    entry = ranged_entry(mocks, SubmissionStatus.ASSESSING)
    mocks["submission"].get_by_id.return_value = submission(SubmissionStatus.ASSESSING, ACTOR)

    with pytest.raises(ForbiddenError, match="own"):
        assessments.put_my_assessment(
            entry.id, ACTOR.lecturer_id, AssessmentPutRequest(value_given=Decimal("1.5"))
        )


def test_assessing_only_while_status_is_assessing(
    assessments: AssessmentService, mocks: dict[str, MagicMock]
) -> None:
    entry = ranged_entry(mocks, SubmissionStatus.DRAFT)

    with pytest.raises(ConflictError, match="not assessing"):
        assessments.put_my_assessment(
            entry.id, ACTOR.lecturer_id, AssessmentPutRequest(value_given=Decimal("1.5"))
        )


def test_single_item_takes_one_assessor(
    assessments: AssessmentService, mocks: dict[str, MagicMock]
) -> None:
    entry = ranged_entry(mocks, SubmissionStatus.ASSESSING)
    mocks["position"].list_active.return_value = [
        MemberPosition(
            lecturer_id=ACTOR.lecturer_id,
            position=PositionCode.EXEC_COMMITTEE,
            start_date=date(2024, 1, 1),
        )
    ]
    mocks["assessment"].get_by_entry_and_assessor.return_value = None
    mocks["assessment"].list_by_entry.return_value = [
        EntryAssessment(
            entry_id=entry.id,
            assessor_id=uuid4(),
            position_used=PositionCode.EXEC_COMMITTEE,
            value_given=Decimal("1.2"),
        )
    ]

    with pytest.raises(ConflictError, match="one assessor"):
        assessments.put_my_assessment(
            entry.id, ACTOR.lecturer_id, AssessmentPutRequest(value_given=Decimal("1.5"))
        )


def test_entry_can_claim_a_publication_the_owner_wrote(
    entries: EntryService, mocks: dict[str, MagicMock]
) -> None:
    mocks["submission"].get_by_id.return_value = submission(SubmissionStatus.DRAFT, ACTOR)
    mocks["submission"].count_entries.return_value = 0
    mocks["publication"].get_by_id.return_value = object()
    mocks["publication"].get_author_ids.return_value = [ACTOR.lecturer_id]

    result = entries.create_entry(uuid4(), CALLER, EntryCreateRequest(item_id=1, publication_id=7))

    assert result.score == Decimal(200)
    mocks["publication"].get_author_ids.assert_called_once_with(7)


def test_entry_cannot_claim_someone_elses_publication(
    entries: EntryService, mocks: dict[str, MagicMock]
) -> None:
    mocks["submission"].get_by_id.return_value = submission(SubmissionStatus.DRAFT, ACTOR)
    mocks["submission"].count_entries.return_value = 0
    mocks["publication"].get_by_id.return_value = object()
    mocks["publication"].get_author_ids.return_value = [uuid4()]

    with pytest.raises(BadRequestError):
        entries.create_entry(uuid4(), CALLER, EntryCreateRequest(item_id=1, publication_id=7))


def test_entry_cannot_claim_a_missing_publication(
    entries: EntryService, mocks: dict[str, MagicMock]
) -> None:
    mocks["submission"].get_by_id.return_value = submission(SubmissionStatus.DRAFT, ACTOR)
    mocks["submission"].count_entries.return_value = 0
    mocks["publication"].get_by_id.return_value = None

    with pytest.raises(BadRequestError):
        entries.create_entry(uuid4(), CALLER, EntryCreateRequest(item_id=1, publication_id=7))


# --- claiming a teaching offering (#354) -----------------------------------------------


def offering(owner: Lecturer = ACTOR, **overrides: object) -> TeachingOffering:
    values: dict[str, object] = {
        "lecturer_id": owner.lecturer_id,
        "entered_by": owner.lecturer_id,
        "academic_year": 2567,
        "term": 1,
        "course_code": "CS361",
        "confirmed_by_owner": True,
    }
    return TeachingOffering(**(values | overrides))


@pytest.fixture
def claimable(mocks: dict[str, MagicMock]) -> TeachingOffering:
    """A draft sheet of ACTOR in a 2567 round, and an offering that may be claimed."""
    mocks["submission"].get_by_id.return_value = submission(SubmissionStatus.DRAFT, ACTOR)
    mocks["submission"].count_entries.return_value = 0
    mocks["round"].get_by_id.return_value = EvaluationRound(id=1, academic_year=2567, is_open=True)
    mocks["offering"].get_claiming_entry.return_value = None
    claimed = offering()
    mocks["offering"].get_by_id.return_value = claimed
    return claimed


def claim(entries: EntryService, offering_id: object) -> object:
    return entries.create_entry(
        uuid4(), CALLER, EntryCreateRequest(item_id=1, teaching_offering_id=offering_id)
    )


def test_entry_can_claim_a_confirmed_offering_of_the_round_year(
    entries: EntryService, mocks: dict[str, MagicMock], claimable: TeachingOffering
) -> None:
    result = claim(entries, claimable.id)

    assert result.teaching_offering_id == claimable.id


def test_entry_cannot_claim_a_missing_offering(
    entries: EntryService, mocks: dict[str, MagicMock], claimable: TeachingOffering
) -> None:
    mocks["offering"].get_by_id.return_value = None

    with pytest.raises(BadRequestError, match="not a teaching offering"):
        claim(entries, uuid4())


def test_entry_cannot_claim_someone_elses_offering(
    entries: EntryService, mocks: dict[str, MagicMock], claimable: TeachingOffering
) -> None:
    mocks["offering"].get_by_id.return_value = offering(Lecturer(name_th="อื่น", email="a@x.th"))

    with pytest.raises(BadRequestError, match="taught yourself"):
        claim(entries, uuid4())


def test_entry_cannot_claim_an_unconfirmed_offering(
    entries: EntryService, mocks: dict[str, MagicMock], claimable: TeachingOffering
) -> None:
    mocks["offering"].get_by_id.return_value = offering(confirmed_by_owner=False)

    with pytest.raises(BadRequestError, match="confirm"):
        claim(entries, uuid4())


def test_entry_cannot_claim_an_offering_of_another_year(
    entries: EntryService, mocks: dict[str, MagicMock], claimable: TeachingOffering
) -> None:
    mocks["offering"].get_by_id.return_value = offering(academic_year=2566)

    with pytest.raises(BadRequestError, match="2566"):
        claim(entries, uuid4())


def test_an_offering_claimed_by_another_line_is_a_conflict(
    entries: EntryService, mocks: dict[str, MagicMock], claimable: TeachingOffering
) -> None:
    mocks["offering"].get_claiming_entry.return_value = (object(), object())

    with pytest.raises(ConflictError, match="already claimed"):
        claim(entries, claimable.id)

    mocks["submission"].add.assert_not_called()


PAST = datetime(2020, 1, 1, tzinfo=UTC)


@pytest.mark.parametrize(
    ("evaluation_round", "message"),
    [
        (EvaluationRound(id=1, is_open=False), "ปิดแล้ว"),
        (EvaluationRound(id=1, is_open=True, submit_due_at=PAST), "เลยกำหนดส่ง"),
    ],
)
def test_no_entry_on_a_draft_once_the_round_stops_taking_work(
    entries: EntryService,
    mocks: dict[str, MagicMock],
    evaluation_round: EvaluationRound,
    message: str,
) -> None:
    mocks["submission"].get_by_id.return_value = submission(SubmissionStatus.DRAFT, ACTOR)
    mocks["submission"].count_entries.return_value = 0
    mocks["round"].get_by_id.return_value = evaluation_round

    with pytest.raises(ConflictError, match=message):
        entries.create_entry(uuid4(), CALLER, EntryCreateRequest(item_id=1))
    mocks["submission"].add.assert_not_called()


def test_a_returned_sheet_stays_fixable_after_the_deadline(
    entries: EntryService, mocks: dict[str, MagicMock]
) -> None:
    mocks["submission"].get_by_id.return_value = submission(SubmissionStatus.RETURNED, ACTOR)
    mocks["submission"].count_entries.return_value = 0
    mocks["round"].get_by_id.return_value = EvaluationRound(id=1, is_open=True, submit_due_at=PAST)

    result = entries.create_entry(uuid4(), CALLER, EntryCreateRequest(item_id=1))

    assert result.score == Decimal(200)

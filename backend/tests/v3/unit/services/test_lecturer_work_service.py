from datetime import date
from decimal import Decimal
from unittest.mock import MagicMock, create_autospec
from uuid import uuid4

import pytest

from app.core.exceptions import ForbiddenError, NotFoundError
from app.v2.models.enums import AcademicRank, PositionCode, SubmissionStatus, VerificationStatus
from app.v2.models.lecturer import Lecturer
from app.v2.models.publication import Publication
from app.v2.models.rubric import RubricCategory, RubricItem, RubricSection, RubricVersion
from app.v2.models.submission import EvaluationRound, Submission, SubmissionEntry
from app.v3.daos.lecturer_dao import LecturerDAO
from app.v3.daos.lecturer_work_dao import LecturerWorkDAO, WorkEntryRow
from app.v3.dtos.lecturer_work_dto import LecturerWorkQuery
from app.v3.security import Actor, HeldPosition, Role
from app.v3.services.lecturer_work_service import LecturerWorkService
from app.v3.services.score_keeper import Rubric, ScoreKeeper
from app.v3.services.scoring import Totals

LECTURER_ID = uuid4()
VIEWER = Actor(uuid4(), frozenset({Role.LECTURER, Role.EXECUTIVE}))


@pytest.fixture
def work_dao() -> MagicMock:
    dao = create_autospec(LecturerWorkDAO, instance=True)
    dao.list_entries.return_value = []
    dao.list_publications.return_value = []
    dao.list_entry_years.return_value = []
    dao.list_publication_years.return_value = []
    dao.get_category_name.return_value = None
    dao.count_evidence_by_entry.return_value = {}
    dao.list_rounds.return_value = []
    return dao


@pytest.fixture
def lecturer_dao() -> MagicMock:
    dao = create_autospec(LecturerDAO, instance=True)
    dao.get_by_id.return_value = Lecturer(
        lecturer_id=LECTURER_ID, name_th="สมชาย", email="somchai@example.ac.th"
    )
    return dao


TEACHING = RubricCategory(
    id=1, version_id=1, code="1", name_th="งานสอน", cap=Decimal(900), sort_order=10
)
ACADEMIC = RubricCategory(
    id=2, version_id=1, code="2", name_th="งานวิชาการ", cap=Decimal(900), sort_order=20
)
RUBRIC = Rubric(
    version=RubricVersion(
        id=1,
        code="2567-r1",
        base_points=Decimal(200),
        overall_cap=Decimal(2000),
        min_required=Decimal(650),
        min_teaching_credits=Decimal(6),
    ),
    categories=[TEACHING, ACADEMIC],
    sections=[],
    items={},
)


@pytest.fixture
def score_keeper() -> MagicMock:
    keeper = create_autospec(ScoreKeeper, instance=True)
    keeper.rubric_of_round.return_value = RUBRIC
    return keeper


@pytest.fixture
def service(
    work_dao: MagicMock, lecturer_dao: MagicMock, score_keeper: MagicMock
) -> LecturerWorkService:
    return LecturerWorkService(work_dao, lecturer_dao, score_keeper)


def evaluation_round(
    round_id: int, year: int, *, is_open: bool = False, start: date | None = None
) -> EvaluationRound:
    return EvaluationRound(
        id=round_id,
        rubric_version_id=1,
        name_th=f"รอบ {year}",
        period_start=start or date(year - 543, 8, 1),
        period_end=date(year - 542, 7, 31),
        salary_effective_on=date(year - 542, 10, 1),
        academic_year=year,
        is_open=is_open,
    )


def sheet(round_id: int, status: SubmissionStatus = SubmissionStatus.DRAFT) -> Submission:
    return Submission(
        id=uuid4(),
        round_id=round_id,
        lecturer_id=LECTURER_ID,
        status=status,
        rank_snapshot=AcademicRank.LECTURER,
        department_snapshot=1,
    )


def row(category_code: str, title: str, year: int = 2567) -> WorkEntryRow:
    category = RubricCategory(
        id=int(category_code),
        version_id=1,
        code=category_code,
        name_th=f"หมวด {category_code}",
        cap=Decimal(900),
        sort_order=10,
    )
    section = RubricSection(
        id=1, category_id=category.id, code=f"{category_code}.1", name_th="ข้อ", sort_order=10
    )
    item = RubricItem(id=1, section_id=1, label_th="รายการ", weight=Decimal(1), unit="topic")
    rnd = EvaluationRound(
        id=1,
        rubric_version_id=1,
        name_th=f"รอบ {year}",
        period_start=date(2024, 8, 1),
        period_end=date(2025, 7, 31),
        salary_effective_on=date(2025, 10, 1),
        academic_year=year,
    )
    submission = Submission(
        id=uuid4(),
        round_id=1,
        lecturer_id=LECTURER_ID,
        status=SubmissionStatus.SUBMITTED,
        rank_snapshot=AcademicRank.LECTURER,
        department_snapshot=1,
    )
    entry = SubmissionEntry(
        id=uuid4(), submission_id=submission.id, item_id=1, title=title, score=Decimal(10)
    )
    return WorkEntryRow(entry, item, section, category, submission, rnd)


def test_unknown_lecturer_is_not_found(
    service: LecturerWorkService, lecturer_dao: MagicMock
) -> None:
    lecturer_dao.get_by_id.return_value = None

    with pytest.raises(NotFoundError):
        service.get_work(uuid4(), VIEWER, LecturerWorkQuery())


def test_entries_are_grouped_by_year_then_category_in_dao_order(
    service: LecturerWorkService, work_dao: MagicMock
) -> None:
    work_dao.list_entries.return_value = [
        row("1", "a", year=2567),
        row("1", "b", year=2567),
        row("4", "c", year=2567),
        row("1", "d", year=2566),
    ]

    result = service.get_work(
        LECTURER_ID, VIEWER, LecturerWorkQuery(academic_year_from=2566, academic_year_to=2567)
    )

    assert [y.academic_year for y in result.years] == [2567, 2566]
    assert [(g.code, [e.title for e in g.entries]) for g in result.years[0].categories] == [
        ("1", ["a", "b"]),
        ("4", ["c"]),
    ]
    assert result.years[0].total_score == Decimal(30)  # 3 entries x score 10
    assert result.years[1].total_score == Decimal(10)
    assert result.total == 4
    work_dao.list_entries.assert_called_once_with(
        LECTURER_ID, academic_year_from=2566, academic_year_to=2567, category_code=None
    )


def test_each_entry_reports_its_own_evidence_count(
    service: LecturerWorkService, work_dao: MagicMock
) -> None:
    with_evidence = row("1", "has evidence", year=2567)
    without_evidence = row("1", "no evidence", year=2567)
    work_dao.list_entries.return_value = [with_evidence, without_evidence]
    work_dao.count_evidence_by_entry.return_value = {with_evidence.entry.id: 3}

    result = service.get_work(LECTURER_ID, VIEWER, LecturerWorkQuery())

    entries = {e.title: e.evidence_count for e in result.years[0].categories[0].entries}
    assert entries == {"has evidence": 3, "no evidence": 0}
    work_dao.count_evidence_by_entry.assert_called_once_with(
        [with_evidence.entry.id, without_evidence.entry.id]
    )


def test_publications_use_the_ce_year_range_and_report_be(
    service: LecturerWorkService, work_dao: MagicMock
) -> None:
    work_dao.list_publications.return_value = [
        (
            Publication(
                publication_id=1,
                title="Paper",
                publication_year=2024,
                verification_status=VerificationStatus.VERIFIED,
            ),
            1,
        )
    ]

    result = service.get_work(
        LECTURER_ID, VIEWER, LecturerWorkQuery(academic_year_from=2567, academic_year_to=2567)
    )

    work_dao.list_publications.assert_called_once_with(
        LECTURER_ID, publication_year_from=2024, publication_year_to=2024
    )
    assert result.years[0].academic_year == 2567
    assert result.years[0].publications[0].academic_year == 2567
    assert result.years[0].publications[0].verification_status is VerificationStatus.VERIFIED


def test_publications_are_left_out_for_other_categories(
    service: LecturerWorkService, work_dao: MagicMock
) -> None:
    result = service.get_work(LECTURER_ID, VIEWER, LecturerWorkQuery(category="1"))

    work_dao.list_publications.assert_not_called()
    assert result.years == []


def test_empty_result_still_describes_the_search(
    service: LecturerWorkService, work_dao: MagicMock
) -> None:
    work_dao.get_category_name.return_value = "งานวิชาการ"
    work_dao.list_entry_years.return_value = [2566, 2568]
    work_dao.list_publication_years.return_value = [2023]

    result = service.get_work(
        LECTURER_ID,
        VIEWER,
        LecturerWorkQuery(academic_year_from=2567, academic_year_to=2567, category="2"),
    )

    assert result.total == 0
    assert result.years == []
    assert result.filters.model_dump() == {
        "academic_year_from": 2567,
        "academic_year_to": 2567,
        "category": "2",
        "category_name_th": "งานวิชาการ",
    }
    assert result.available_years == [2568, 2566]


@pytest.mark.parametrize(
    ("actor", "allowed"),
    [
        (Actor(LECTURER_ID, frozenset({Role.LECTURER})), True),
        (Actor(uuid4(), frozenset({Role.LECTURER})), False),
        (
            Actor(
                uuid4(),
                frozenset({Role.LECTURER}),
                frozenset({HeldPosition(PositionCode.DEPT_CHAIR, 7)}),
            ),
            True,
        ),
        (
            Actor(
                uuid4(),
                frozenset({Role.LECTURER}),
                frozenset({HeldPosition(PositionCode.DEPT_CHAIR, 8)}),
            ),
            False,
        ),
    ],
    ids=["self", "another-lecturer", "chair-of-their-department", "chair-elsewhere"],
)
def test_who_may_see_a_lecturers_work(
    service: LecturerWorkService, lecturer_dao: MagicMock, actor: Actor, allowed: bool
) -> None:
    lecturer_dao.get_by_id.return_value.department_id = 7

    if allowed:
        service.get_work(LECTURER_ID, actor, LecturerWorkQuery())
    else:
        with pytest.raises(ForbiddenError):
            service.get_work(LECTURER_ID, actor, LecturerWorkQuery())


def test_entries_carry_the_publication_they_claim(
    service: LecturerWorkService, work_dao: MagicMock
) -> None:
    linked = row("2", "paper line")
    linked.entry.publication_id = 42
    work_dao.list_entries.return_value = [linked, row("2", "talk")]

    result = service.get_work(LECTURER_ID, VIEWER, LecturerWorkQuery())

    assert {e.title: e.publication_id for e in result.years[0].categories[0].entries} == {
        "paper line": 42,
        "talk": None,
    }


def test_a_round_with_a_sheet_is_scored_like_the_sheet_summary(
    service: LecturerWorkService, work_dao: MagicMock, score_keeper: MagicMock
) -> None:
    submitted = sheet(3, SubmissionStatus.DEPT_APPROVED)
    work_dao.list_rounds.return_value = [(evaluation_round(3, 2568), submitted)]
    score_keeper.totals.return_value = Totals(
        raw_total=Decimal(1100),
        capped_total=Decimal(950),
        teaching_credits=Decimal(4),
        categories={1: (Decimal(1050), Decimal(900)), 2: (Decimal(50), Decimal(50))},
    )

    (only,) = service.get_work(LECTURER_ID, VIEWER, LecturerWorkQuery()).rounds

    score_keeper.totals.assert_called_once_with(submitted, RUBRIC)
    assert (only.round_id, only.min_required, only.min_teaching_credits) == (
        3,
        Decimal(650),
        Decimal(6),
    )
    assert only.submission is not None
    assert only.submission.status is SubmissionStatus.DEPT_APPROVED
    assert (only.submission.capped_total, only.submission.teaching_credits) == (
        Decimal(950),
        Decimal(4),
    )
    assert [(c.code, c.raw_score, c.capped_score) for c in only.submission.categories] == [
        ("1", Decimal(1050), Decimal(900)),
        ("2", Decimal(50), Decimal(50)),
    ]


def test_rounds_without_a_sheet_show_from_the_first_sheet_on_and_while_open(
    service: LecturerWorkService, work_dao: MagicMock, score_keeper: MagicMock
) -> None:
    score_keeper.totals.return_value = Totals(
        raw_total=Decimal(0), capped_total=Decimal(0), teaching_credits=Decimal(0)
    )
    work_dao.list_rounds.return_value = [
        (evaluation_round(5, 2570, is_open=True), None),  # open, no sheet yet: shows
        (evaluation_round(4, 2569), None),  # closed after the first sheet: a missed round
        (evaluation_round(3, 2568), sheet(3)),
        (evaluation_round(2, 2567), None),  # closed before the first sheet: left out
    ]

    rounds = service.get_work(LECTURER_ID, VIEWER, LecturerWorkQuery()).rounds

    assert [(r.round_id, r.submission is None) for r in rounds] == [
        (5, True),
        (4, True),
        (3, False),
    ]


def test_a_lecturer_with_no_sheet_sees_only_open_rounds(
    service: LecturerWorkService, work_dao: MagicMock
) -> None:
    work_dao.list_rounds.return_value = [
        (evaluation_round(5, 2570, is_open=True), None),
        (evaluation_round(4, 2569), None),
    ]

    rounds = service.get_work(LECTURER_ID, VIEWER, LecturerWorkQuery()).rounds

    assert [r.round_id for r in rounds] == [5]


def test_rounds_follow_the_year_range_but_not_the_category(
    service: LecturerWorkService, work_dao: MagicMock, score_keeper: MagicMock
) -> None:
    score_keeper.totals.return_value = Totals(
        raw_total=Decimal(0), capped_total=Decimal(0), teaching_credits=Decimal(0)
    )
    work_dao.list_rounds.return_value = [
        (evaluation_round(4, 2569), sheet(4)),
        (evaluation_round(3, 2568), None),  # a gap: the first sheet is outside the range
        (evaluation_round(2, 2567), sheet(2)),
    ]

    rounds = service.get_work(
        LECTURER_ID,
        VIEWER,
        LecturerWorkQuery(academic_year_from=2568, academic_year_to=2568, category="1"),
    ).rounds

    assert [(r.round_id, r.submission) for r in rounds] == [(3, None)]
    work_dao.list_rounds.assert_called_once_with(LECTURER_ID)


def test_cuts_say_which_cap_took_the_points(
    service: LecturerWorkService, work_dao: MagicMock, score_keeper: MagicMock
) -> None:
    lectures = RubricSection(id=11, category_id=1, code="1.1", name_th="วิชาบรรยาย", sort_order=1)
    projects = RubricSection(
        id=14, category_id=1, code="1.4", name_th="ซีเนียร์โปรเจก", sort_order=2, cap=Decimal(200)
    )
    score_keeper.rubric_of_round.return_value = Rubric(
        version=RUBRIC.version,
        categories=[TEACHING],
        sections=[lectures, projects],
        items={},
    )
    # 1.1: 800 counted in full; 1.4: 1020 cut to 200; category: 1000 cut to its cap of 900
    score_keeper.totals.return_value = Totals(
        raw_total=Decimal(1820),
        capped_total=Decimal(900),
        teaching_credits=Decimal(6),
        categories={1: (Decimal(1820), Decimal(900))},
        sections={11: (Decimal(800), Decimal(800)), 14: (Decimal(1020), Decimal(200))},
    )
    work_dao.list_rounds.return_value = [(evaluation_round(3, 2568), sheet(3))]

    (only,) = service.get_work(LECTURER_ID, VIEWER, LecturerWorkQuery()).rounds

    assert only.submission is not None
    cuts = only.submission.categories[0].cuts
    assert [(c.level, c.code, c.cap, c.before_cap, c.counted) for c in cuts] == [
        ("section", "1.4", Decimal(200), Decimal(1020), Decimal(200)),
        ("category", "1", Decimal(900), Decimal(1000), Decimal(900)),
    ]

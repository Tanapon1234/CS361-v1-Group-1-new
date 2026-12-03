"""The round report's per-category scores (V4 #406), with mocked DAOs."""

from datetime import date
from decimal import Decimal
from unittest.mock import MagicMock, create_autospec
from uuid import uuid4

import pytest

from app.v2.models.enums import AcademicRank, SubmissionStatus
from app.v2.models.lecturer import Lecturer
from app.v2.models.rubric import RubricCategory, RubricItem, RubricSection, RubricVersion
from app.v2.models.submission import EvaluationRound, Submission
from app.v3.daos.evaluation_round_dao import EvaluationRoundDAO
from app.v3.daos.lecturer_dao import LecturerDAO
from app.v3.daos.rubric_dao import RubricDAO
from app.v3.daos.submission_dao import SubmissionDAO
from app.v3.dtos.round_dto import RoundReportQuery
from app.v3.security import Actor, Role
from app.v3.services.round_service import RoundService

EXECUTIVE = Actor(uuid4(), frozenset({Role.EXECUTIVE}))


@pytest.fixture
def daos() -> dict[str, MagicMock]:
    return {
        "round": create_autospec(EvaluationRoundDAO, instance=True),
        "rubric": create_autospec(RubricDAO, instance=True),
        "submission": create_autospec(SubmissionDAO, instance=True),
        "lecturer": create_autospec(LecturerDAO, instance=True),
    }


@pytest.fixture
def service(daos: dict[str, MagicMock]) -> RoundService:
    version = RubricVersion(id=1, code="r1", overall_cap=Decimal(2000))
    # Category 1 capped at 300, with a section capped at 200; category 2 has no cap that bites
    daos["round"].get_by_id.return_value = EvaluationRound(
        id=7,
        rubric_version_id=1,
        name_th="รอบทดสอบ",
        period_start=date(2026, 1, 1),
        period_end=date(2026, 6, 30),
        salary_effective_on=date(2026, 10, 1),
        academic_year=2568,
    )
    daos["rubric"].get_version.return_value = version
    daos["rubric"].list_categories.return_value = [
        RubricCategory(
            id=2, version_id=1, code="2", name_th="งานวิชาการ", cap=Decimal(900), sort_order=2
        ),
        RubricCategory(
            id=1, version_id=1, code="1", name_th="งานสอน", cap=Decimal(300), sort_order=1
        ),
    ]
    daos["rubric"].list_sections_of_version.return_value = [
        RubricSection(id=10, category_id=1, code="1.1", name_th="บรรยาย", sort_order=1),
        RubricSection(
            id=11, category_id=1, code="1.4", name_th="โครงงาน", cap=Decimal(200), sort_order=2
        ),
        RubricSection(id=20, category_id=2, code="2.3", name_th="บทความ", sort_order=1),
    ]
    daos["rubric"].list_items_of_version.return_value = [
        RubricItem(id=101, section_id=10, label_th="บรรยาย", weight=1, unit="credit"),
        RubricItem(id=111, section_id=11, label_th="ที่ปรึกษา", weight=0.2, unit="topic"),
        RubricItem(id=201, section_id=20, label_th="Q1", weight=2.25, unit="topic"),
    ]
    return RoundService(daos["round"], daos["rubric"], daos["submission"], daos["lecturer"])


def sheet(status: SubmissionStatus) -> tuple[Submission, Lecturer]:
    lecturer = Lecturer(lecturer_id=uuid4(), name_th="ทดสอบ", email="t@x.th", department_id=1)
    submission = Submission(
        id=uuid4(),
        round_id=7,
        lecturer_id=lecturer.lecturer_id,
        status=status,
        rank_snapshot=AcademicRank.LECTURER,
        department_snapshot=1,
    )
    return submission, lecturer


def test_rows_carry_category_scores_for_draft_and_submitted_sheets(
    service: RoundService, daos: dict[str, MagicMock]
) -> None:
    draft, submitted = sheet(SubmissionStatus.DRAFT), sheet(SubmissionStatus.SUBMITTED)
    daos["submission"].list_with_lecturer.return_value = [draft, submitted]
    daos["submission"].list_entry_scores.return_value = [
        # draft: 150 + 960 (section cap 200) = 350 raw 1110, then category cap 300
        (draft[0].id, 101, Decimal("150"), Decimal("3")),
        (draft[0].id, 111, Decimal("960"), None),
        (draft[0].id, 201, Decimal("450"), None),
        # submitted: one paper only
        (submitted[0].id, 201, Decimal("225"), None),
        # a line of an item the rubric no longer has is left out
        (submitted[0].id, 999, Decimal("50"), None),
    ]

    report = service.get_report(7, EXECUTIVE, RoundReportQuery(department_id=1))

    daos["submission"].list_entry_scores.assert_called_once_with(7, 1)
    first, second = report.rows
    assert [(c.code, c.raw_score, c.capped_score) for c in first.categories] == [
        ("1", Decimal("1110"), Decimal("300")),
        ("2", Decimal("450"), Decimal("450")),
    ]
    assert [(c.code, c.raw_score, c.capped_score) for c in second.categories] == [
        ("1", Decimal("0"), Decimal("0")),
        ("2", Decimal("225"), Decimal("225")),
    ]


def test_a_sheet_without_lines_has_zero_in_every_category(
    service: RoundService, daos: dict[str, MagicMock]
) -> None:
    daos["submission"].list_with_lecturer.return_value = [sheet(SubmissionStatus.DRAFT)]
    daos["submission"].list_entry_scores.return_value = []

    (row,) = service.get_report(7, EXECUTIVE, RoundReportQuery(department_id=1)).rows

    assert [c.capped_score for c in row.categories] == [Decimal("0"), Decimal("0")]

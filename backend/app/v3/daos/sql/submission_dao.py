from collections.abc import Mapping, Sequence
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import delete, func
from sqlmodel import col, select

from app.v2.models.enums import SubmissionStatus
from app.v2.models.lecturer import Lecturer
from app.v2.models.rubric import RubricCategory, RubricItem
from app.v2.models.submission import (
    EvaluationRound,
    Submission,
    SubmissionApproval,
    SubmissionCategoryTotal,
    SubmissionEntry,
)
from app.v3.daos.sql.base import SqlDAO
from app.v3.daos.submission_dao import SubmissionDAO, SubmissionEntity

#: Hard cap on one department-report query, so a growing department/year range can't
#: make this endpoint return an unbounded response (V4: reporting at scale).
MAX_REPORT_ROWS = 5000


class SqlSubmissionDAO(SqlDAO, SubmissionDAO):
    # --- submission ---

    def get_by_id(self, submission_id: UUID) -> Submission | None:
        return self.session.get(Submission, submission_id)

    def get_by_round_and_lecturer(self, round_id: int, lecturer_id: UUID) -> Submission | None:
        statement = select(Submission).where(
            Submission.round_id == round_id, Submission.lecturer_id == lecturer_id
        )
        return self.session.exec(statement).first()

    def find_page(
        self,
        *,
        round_id: int | None,
        lecturer_id: UUID | None,
        department_id: int | None,
        status: SubmissionStatus | None,
        limit: int,
        offset: int,
    ) -> tuple[Sequence[Submission], int]:
        statement = select(Submission)
        if round_id is not None:
            statement = statement.where(Submission.round_id == round_id)
        if lecturer_id is not None:
            statement = statement.where(Submission.lecturer_id == lecturer_id)
        if department_id is not None:
            statement = statement.where(Submission.department_snapshot == department_id)
        if status is not None:
            statement = statement.where(Submission.status == status)
        total = self.session.exec(select(func.count()).select_from(statement.subquery())).one()
        items = self.session.exec(
            statement.order_by(col(Submission.created_at).desc(), col(Submission.id))
            .offset(offset)
            .limit(limit)
        ).all()
        return items, total

    def list_with_lecturer(
        self, round_id: int, department_id: int | None
    ) -> Sequence[tuple[Submission, Lecturer]]:
        statement = (
            select(Submission, Lecturer)
            .join(Lecturer, col(Lecturer.lecturer_id) == Submission.lecturer_id)
            .where(Submission.round_id == round_id)
        )
        if department_id is not None:
            statement = statement.where(Submission.department_snapshot == department_id)
        return self.session.exec(statement.order_by(col(Lecturer.name_th))).all()

    def list_entry_scores(
        self, round_id: int, department_id: int | None
    ) -> Sequence[tuple[UUID, int, Decimal, Decimal | None]]:
        statement = (
            select(
                SubmissionEntry.submission_id,
                SubmissionEntry.item_id,
                SubmissionEntry.score,
                SubmissionEntry.credits,
            )
            .join(Submission, col(Submission.id) == SubmissionEntry.submission_id)
            .where(Submission.round_id == round_id)
        )
        if department_id is not None:
            statement = statement.where(Submission.department_snapshot == department_id)
        return self.session.exec(statement).all()

    def list_department_category_totals(
        self,
        department_id: int,
        *,
        academic_year_from: int,
        academic_year_to: int,
        category_code: str | None = None,
        lecturer_id: UUID | None = None,
    ) -> Sequence[tuple[UUID, str, int, str, str, Decimal, Decimal]]:
        statement = (
            select(
                Lecturer.lecturer_id,
                Lecturer.name_th,
                EvaluationRound.academic_year,
                RubricCategory.code,
                RubricCategory.name_th,
                SubmissionCategoryTotal.raw_score,
                SubmissionCategoryTotal.capped_score,
            )
            .join(Submission, Submission.id == SubmissionCategoryTotal.submission_id)
            .join(Lecturer, col(Lecturer.lecturer_id) == Submission.lecturer_id)
            .join(EvaluationRound, EvaluationRound.id == Submission.round_id)
            .join(RubricCategory, RubricCategory.id == SubmissionCategoryTotal.category_id)
            .where(Submission.department_snapshot == department_id)
            .where(col(EvaluationRound.academic_year) >= academic_year_from)
            .where(col(EvaluationRound.academic_year) <= academic_year_to)
        )
        if category_code is not None:
            statement = statement.where(RubricCategory.code == category_code)
        if lecturer_id is not None:
            statement = statement.where(Submission.lecturer_id == lecturer_id)
        statement = statement.order_by(
            col(EvaluationRound.academic_year).desc(),
            col(Lecturer.name_th),
            col(RubricCategory.sort_order),
        ).limit(MAX_REPORT_ROWS)
        return self.session.exec(statement).all()

    def find_lecturers_with_department_data(
        self, department_id: int, *, academic_year_from: int, academic_year_to: int
    ) -> Sequence[tuple[UUID, int]]:
        statement = (
            select(Submission.lecturer_id, EvaluationRound.academic_year)
            .join(SubmissionCategoryTotal, SubmissionCategoryTotal.submission_id == Submission.id)
            .join(EvaluationRound, EvaluationRound.id == Submission.round_id)
            .where(Submission.department_snapshot == department_id)
            .where(col(EvaluationRound.academic_year) >= academic_year_from)
            .where(col(EvaluationRound.academic_year) <= academic_year_to)
            .distinct()
        )
        return self.session.exec(statement).all()

    # --- entries ---

    def get_entry(self, entry_id: UUID) -> SubmissionEntry | None:
        return self.session.get(SubmissionEntry, entry_id)

    def list_entries(
        self, submission_id: UUID, *, section_id: int | None = None
    ) -> Sequence[SubmissionEntry]:
        statement = select(SubmissionEntry).where(SubmissionEntry.submission_id == submission_id)
        if section_id is not None:
            statement = statement.join(
                RubricItem, col(RubricItem.id) == SubmissionEntry.item_id
            ).where(RubricItem.section_id == section_id)
        statement = statement.order_by(
            col(SubmissionEntry.sort_order), col(SubmissionEntry.created_at)
        )
        return self.session.exec(statement).all()

    def count_entries(
        self,
        submission_id: UUID,
        *,
        item_id: int | None = None,
        section_id: int | None = None,
        exclude_entry_id: UUID | None = None,
    ) -> int:
        statement = (
            select(func.count())
            .select_from(SubmissionEntry)
            .where(SubmissionEntry.submission_id == submission_id)
        )
        if item_id is not None:
            statement = statement.where(SubmissionEntry.item_id == item_id)
        if section_id is not None:
            statement = statement.join(
                RubricItem, col(RubricItem.id) == SubmissionEntry.item_id
            ).where(RubricItem.section_id == section_id)
        if exclude_entry_id is not None:
            statement = statement.where(SubmissionEntry.id != exclude_entry_id)
        return self.session.exec(statement).one()

    # --- frozen totals ---

    def list_category_totals(self, submission_id: UUID) -> Sequence[SubmissionCategoryTotal]:
        statement = select(SubmissionCategoryTotal).where(
            SubmissionCategoryTotal.submission_id == submission_id
        )
        return self.session.exec(statement).all()

    def replace_category_totals(
        self, submission_id: UUID, totals: Sequence[SubmissionCategoryTotal]
    ) -> None:
        self.session.execute(
            delete(SubmissionCategoryTotal).where(
                col(SubmissionCategoryTotal.submission_id) == submission_id
            )
        )
        self.session.add_all(totals)
        self.session.flush()

    # --- approvals ---

    def list_approvals(self, submission_id: UUID) -> Sequence[SubmissionApproval]:
        statement = (
            select(SubmissionApproval)
            .where(SubmissionApproval.submission_id == submission_id)
            .order_by(col(SubmissionApproval.signed_at), col(SubmissionApproval.id))
        )
        return self.session.exec(statement).all()

    # --- write ---

    def add[T: SubmissionEntity](self, entity: T) -> T:
        return self._add(entity)

    def update[T: SubmissionEntity](self, entity: T, values: Mapping[str, Any]) -> T:
        return self._update(entity, values)

    def delete(self, entity: Submission | SubmissionEntry) -> None:
        self._delete(entity)

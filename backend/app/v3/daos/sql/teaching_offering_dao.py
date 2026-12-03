from collections.abc import Mapping, Sequence
from typing import Any
from uuid import UUID

from sqlalchemy import func
from sqlmodel import col, select

from app.v2.models.submission import Submission, SubmissionEntry
from app.v2.models.teaching_offering import TeachingOffering
from app.v3.daos.sql.base import SqlDAO
from app.v3.daos.teaching_offering_dao import TeachingOfferingDAO


class SqlTeachingOfferingDAO(SqlDAO, TeachingOfferingDAO):
    def get_by_id(self, offering_id: UUID) -> TeachingOffering | None:
        return self.session.get(TeachingOffering, offering_id)

    def find_page(
        self,
        lecturer_id: UUID,
        *,
        academic_year: int | None,
        term: int | None,
        limit: int,
        offset: int,
    ) -> tuple[Sequence[TeachingOffering], int]:
        statement = select(TeachingOffering).where(TeachingOffering.lecturer_id == lecturer_id)
        if academic_year is not None:
            statement = statement.where(TeachingOffering.academic_year == academic_year)
        if term is not None:
            statement = statement.where(TeachingOffering.term == term)
        total = self.session.exec(select(func.count()).select_from(statement.subquery())).one()
        items = self.session.exec(
            statement.order_by(
                col(TeachingOffering.academic_year).desc(),
                col(TeachingOffering.term).desc().nulls_last(),
                col(TeachingOffering.course_code).asc(),
                col(TeachingOffering.section_no).asc().nulls_first(),
                col(TeachingOffering.id).asc(),
            )
            .offset(offset)
            .limit(limit)
        ).all()
        return items, total

    def find_same_term(
        self,
        lecturer_id: UUID,
        academic_year: int,
        term: int,
        course_code: str,
        section_no: str | None,
        *,
        exclude_id: UUID | None,
    ) -> TeachingOffering | None:
        statement = select(TeachingOffering).where(
            TeachingOffering.lecturer_id == lecturer_id,
            TeachingOffering.academic_year == academic_year,
            TeachingOffering.term == term,
            TeachingOffering.course_code == course_code,
            func.coalesce(TeachingOffering.section_no, "") == (section_no or ""),
        )
        if exclude_id is not None:
            statement = statement.where(TeachingOffering.id != exclude_id)
        return self.session.exec(statement).first()

    def add(self, offering: TeachingOffering) -> TeachingOffering:
        return self._add(offering)

    def update(self, offering: TeachingOffering, values: Mapping[str, Any]) -> TeachingOffering:
        return self._update(offering, values)

    def delete(self, offering: TeachingOffering) -> None:
        self._delete(offering)

    def get_claiming_entry(
        self, offering_id: UUID, *, exclude_entry_id: UUID | None = None
    ) -> tuple[SubmissionEntry, Submission] | None:
        statement = (
            select(SubmissionEntry, Submission)
            .join(Submission, col(Submission.id) == col(SubmissionEntry.submission_id))
            .where(SubmissionEntry.teaching_offering_id == offering_id)
        )
        if exclude_entry_id is not None:
            statement = statement.where(SubmissionEntry.id != exclude_entry_id)
        row = self.session.exec(statement).first()
        return None if row is None else (row[0], row[1])

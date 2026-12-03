"""A course a lecturer taught in one term (016_teaching_offering.sql, 017 adds `schedule`)."""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel

from app.v2.models.base import fk, timestamp_field, uuid_pk


class TeachingOffering(SQLModel, table=True):
    """The lecturer's own record of a taught course, attached to at most one submission line.

    `term` is 1, 2 or 3 (summer); NULL on offerings converted from older lines. `schedule` is
    the weekly slots as JSON, `[{"weekday": 1, "start": "13:30", "end": "15:00", "room": ...}]`,
    validated by the DTO (weekday 1 = Monday ... 7 = Sunday). Staff may
    create or change an offering for a lecturer in their department; `confirmed_by_owner`
    stays false until the owner confirms it.
    """

    __tablename__ = "teaching_offering"
    __table_args__ = (sa.Index(None, "lecturer_id", "academic_year"),)

    id: uuid.UUID = uuid_pk()
    lecturer_id: uuid.UUID = Field(sa_column_args=[fk("lecturer.lecturer_id", cascade=False)])
    academic_year: int = Field(sa_type=sa.SmallInteger)
    term: int | None = Field(default=None, sa_type=sa.SmallInteger)
    course_code: str = Field(max_length=15)
    section_no: str | None = Field(default=None, max_length=10)
    title: str | None = Field(default=None, max_length=500)
    student_count: int | None = None
    credits: Decimal | None = Field(default=None, sa_type=sa.Numeric(5, 2))
    schedule: list[dict[str, Any]] = Field(
        default_factory=list,
        sa_column_kwargs={"server_default": sa.text("'[]'::jsonb")},
        sa_type=JSONB,
        nullable=False,
    )
    entered_by: uuid.UUID = Field(sa_column_args=[fk("lecturer.lecturer_id", cascade=False)])
    confirmed_by_owner: bool = Field(default=True)
    created_at: datetime = timestamp_field()
    updated_at: datetime = timestamp_field(auto_update=True)

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import Field, field_validator

from app.v3.dtos.base import RequestDTO, ResponseDTO
from app.v3.dtos.common import Number, PageQuery


class TeachingOfferingCreateRequest(RequestDTO):
    """A course taught in one term. `term` is required: 1, 2, or 3 (summer)."""

    academic_year: int = Field(ge=1, le=32767, examples=[2567])
    term: int = Field(ge=1, le=3)
    course_code: str = Field(min_length=1, max_length=15, examples=["CS361"])
    section_no: str | None = Field(default=None, max_length=10)
    title: str | None = Field(default=None, max_length=500)
    student_count: int | None = Field(default=None, ge=0)
    credits: Decimal | None = Field(default=None, ge=0, max_digits=5, decimal_places=2)


class TeachingOfferingUpdateRequest(RequestDTO):
    """Only sent fields change."""

    academic_year: int | None = Field(default=None, ge=1, le=32767)
    term: int | None = Field(default=None, ge=1, le=3)
    course_code: str | None = Field(default=None, min_length=1, max_length=15)
    section_no: str | None = Field(default=None, max_length=10)
    title: str | None = Field(default=None, max_length=500)
    student_count: int | None = Field(default=None, ge=0)
    credits: Decimal | None = Field(default=None, ge=0, max_digits=5, decimal_places=2)

    @field_validator("academic_year", "term", "course_code")
    @classmethod
    def must_not_be_null(cls, value: object) -> object:
        if value is None:
            raise ValueError("field must not be null")
        return value


class TeachingOfferingListQuery(PageQuery):
    academic_year: int | None = Field(default=None, ge=1, le=32767)
    term: int | None = Field(default=None, ge=1, le=3)


class TeachingOfferingResponse(ResponseDTO):
    id: UUID
    lecturer_id: UUID
    academic_year: int
    # NULL on an offering converted from an older line, which never recorded a term
    term: int | None
    course_code: str
    section_no: str | None
    title: str | None
    student_count: int | None
    credits: Number | None
    entered_by: UUID
    # False while a staff-made or staff-changed offering waits for the owner to confirm it
    confirmed_by_owner: bool
    created_at: datetime
    updated_at: datetime

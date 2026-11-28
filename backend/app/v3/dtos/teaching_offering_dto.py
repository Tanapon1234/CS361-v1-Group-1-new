from datetime import datetime, time
from decimal import Decimal
from uuid import UUID

from pydantic import Field, field_serializer, field_validator, model_validator

from app.v3.dtos.base import RequestDTO, ResponseDTO
from app.v3.dtos.common import Number, PageQuery

MAX_SLOTS = 14


class ScheduleSlot(RequestDTO):
    """One weekly meeting of a course: weekday 1 (Monday) to 7 (Sunday), HH:MM times."""

    weekday: int = Field(ge=1, le=7, examples=[2])
    start: time = Field(examples=["13:30"])
    end: time = Field(examples=["15:00"])
    room: str | None = Field(default=None, max_length=100, examples=["LC5-S204"])

    @field_validator("start", "end")
    @classmethod
    def whole_minutes(cls, value: time) -> time:
        return value.replace(second=0, microsecond=0, tzinfo=None)

    @field_validator("room")
    @classmethod
    def blank_room_is_none(cls, value: str | None) -> str | None:
        return value.strip() or None if value is not None else None

    @model_validator(mode="after")
    def ends_after_start(self) -> "ScheduleSlot":
        if self.end <= self.start:
            raise ValueError("end must be after start")
        return self

    @field_serializer("start", "end")
    def hh_mm(self, value: time) -> str:
        return value.strftime("%H:%M")


def schedule_json(slots: list[ScheduleSlot]) -> list[dict[str, object]]:
    """Slots as stored in the JSONB column, in weekday and time order."""
    ordered = sorted(slots, key=lambda slot: (slot.weekday, slot.start))
    return [slot.model_dump(mode="json") for slot in ordered]


class TeachingOfferingCreateRequest(RequestDTO):
    """A course taught in one term. `term` is required: 1, 2, or 3 (summer)."""

    academic_year: int = Field(ge=1, le=32767, examples=[2567])
    term: int = Field(ge=1, le=3)
    course_code: str = Field(min_length=1, max_length=15, examples=["CS361"])
    section_no: str | None = Field(default=None, max_length=10)
    title: str | None = Field(default=None, max_length=500)
    student_count: int | None = Field(default=None, ge=0)
    credits: Decimal | None = Field(default=None, ge=0, max_digits=5, decimal_places=2)
    schedule: list[ScheduleSlot] = Field(default_factory=list, max_length=MAX_SLOTS)


class TeachingOfferingUpdateRequest(RequestDTO):
    """Only sent fields change."""

    academic_year: int | None = Field(default=None, ge=1, le=32767)
    term: int | None = Field(default=None, ge=1, le=3)
    course_code: str | None = Field(default=None, min_length=1, max_length=15)
    section_no: str | None = Field(default=None, max_length=10)
    title: str | None = Field(default=None, max_length=500)
    student_count: int | None = Field(default=None, ge=0)
    credits: Decimal | None = Field(default=None, ge=0, max_digits=5, decimal_places=2)
    # The whole list replaces the old one; send [] to clear it
    schedule: list[ScheduleSlot] | None = Field(default=None, max_length=MAX_SLOTS)

    @field_validator("academic_year", "term", "course_code", "schedule")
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
    # Weekly slots, weekday then start time
    schedule: list[ScheduleSlot]
    entered_by: UUID
    # False while a staff-made or staff-changed offering waits for the owner to confirm it
    confirmed_by_owner: bool
    created_at: datetime
    updated_at: datetime

"""`GET /lecturers/{lecturer_id}/work`: one lecturer's work, filtered by a year range
and category, grouped by academic year then category."""

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import Field

from app.v2.models.enums import SubmissionStatus, VerificationStatus
from app.v3.dtos.base import QueryDTO, ResponseDTO
from app.v3.dtos.common import Number


class LecturerWorkQuery(QueryDTO):
    academic_year_from: int | None = Field(
        default=None, ge=2400, le=2800, description="Buddhist Era year, e.g. 2566"
    )
    academic_year_to: int | None = Field(
        default=None, ge=2400, le=2800, description="Buddhist Era year, e.g. 2568"
    )
    category: str | None = Field(
        default=None, min_length=1, max_length=5, description="rubric_category.code, e.g. 2"
    )


class LecturerWorkFilters(ResponseDTO):
    """The filters that produced this result, so a client can describe an empty one."""

    academic_year_from: int | None
    academic_year_to: int | None
    category: str | None
    category_name_th: str | None


class WorkEntryResponse(ResponseDTO):
    entry_id: UUID
    submission_id: UUID
    submission_status: SubmissionStatus
    round_id: int
    round_name_th: str
    academic_year: int
    semester: int | None
    section_code: str
    section_name_th: str
    item_label_th: str
    title: str | None
    course_code: str | None
    quantity: Number
    score: Number
    evidence_count: int = Field(description="Supporting files attached to this entry")
    publication_id: int | None = Field(description="The publication this entry claims, if any")


class WorkCategoryGroup(ResponseDTO):
    code: str
    name_th: str
    entries: list[WorkEntryResponse]
    total_score: Number = Field(description="Sum of entries' score in this category, this year")


class WorkPublicationResponse(ResponseDTO):
    publication_id: int
    title: str
    publication_year: int | None
    academic_year: int | None = Field(description="publication_year converted to B.E.")
    venue: str | None
    doi: str | None
    author_order: int | None
    verification_status: VerificationStatus


class WorkYearGroup(ResponseDTO):
    academic_year: int
    categories: list[WorkCategoryGroup]
    publications: list[WorkPublicationResponse]
    total_score: Number = Field(description="Sum of every entry's score in this year")


class WorkRoundCut(ResponseDTO):
    """Where points were cut: a rubric section over its own cap, or the category over its cap."""

    level: Literal["section", "category"]
    code: str
    name_th: str
    cap: Number
    before_cap: Number = Field(description="What it added up to before this cap")
    counted: Number = Field(description="What it counts for after this cap")


class WorkRoundCategory(ResponseDTO):
    code: str
    name_th: str
    cap: Number
    raw_score: Number = Field(description="Sum of the entries before any cap")
    capped_score: Number
    cuts: list[WorkRoundCut] = Field(
        default_factory=list,
        description="Each cap that cut points in this category, section caps first",
    )


class WorkRoundSubmission(ResponseDTO):
    """The lecturer's sheet in a round, scored like `/submissions/{id}/summary`."""

    submission_id: UUID
    status: SubmissionStatus
    categories: list[WorkRoundCategory] = Field(description="Every category of the round's rubric")
    raw_total: Number
    capped_total: Number = Field(description="After the category caps and the overall cap")
    teaching_credits: Number


class WorkRound(ResponseDTO):
    """One evaluation round and the lecturer's sheet in it, if any. Not narrowed by `category`:
    whether a sheet meets the minimums always depends on every category."""

    round_id: int
    name_th: str
    academic_year: int
    semester: int | None
    period_start: date
    period_end: date
    submit_due_at: datetime | None
    is_open: bool
    min_required: Number = Field(description="Minimum capped total of the round's rubric")
    min_teaching_credits: Number
    overall_cap: Number
    submission: WorkRoundSubmission | None = Field(description="null: no sheet in this round")


class LecturerWorkResponse(ResponseDTO):
    lecturer_id: UUID
    lecturer_name_th: str
    filters: LecturerWorkFilters
    years: list[WorkYearGroup] = Field(description="Newest academic year first")
    total: int = Field(description="Entries plus publications in this result")
    available_years: list[int] = Field(
        description="Every B.E. year this lecturer has any work in, newest first"
    )
    rounds: list[WorkRound] = Field(
        default_factory=list,
        description=(
            "Rounds in the year range, newest first: every round with a sheet, every open round, "
            "and closed rounds since the lecturer's first sheet (a gap means no sheet was sent)"
        ),
    )

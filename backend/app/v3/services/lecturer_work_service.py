"""One lecturer's work across a range of academic years: workload entries grouped by
year then rubric category, plus the publications they authored, grouped by year.

Years are Buddhist Era like `evaluation_round.academic_year`; `publication.publication_year`
is C.E., so a publication counts for academic year `publication_year + 543`.
Publications belong to the academic-work category (code 2 in rubric version 1), so they are
left out when another category is asked for.

`rounds` gives each evaluation round in the year range with the lecturer's sheet scored the
same way as `/submissions/{id}/summary` (ScoreKeeper), so the summary page and the sheet always
agree. The category filter does not narrow `rounds`: the minimums are about the whole sheet.
"""

from decimal import Decimal
from uuid import UUID

from app.core.exceptions import ForbiddenError, NotFoundError
from app.v2.models.rubric import RubricCategory
from app.v2.models.submission import EvaluationRound, Submission
from app.v3.daos.lecturer_dao import LecturerDAO
from app.v3.daos.lecturer_work_dao import LecturerWorkDAO, WorkEntryRow
from app.v3.dtos.lecturer_work_dto import (
    LecturerWorkFilters,
    LecturerWorkQuery,
    LecturerWorkResponse,
    WorkCategoryGroup,
    WorkEntryResponse,
    WorkPublicationResponse,
    WorkRound,
    WorkRoundCategory,
    WorkRoundCut,
    WorkRoundSubmission,
    WorkYearGroup,
)
from app.v3.security import Actor
from app.v3.services.access import signer_departments
from app.v3.services.score_keeper import Rubric, ScoreKeeper
from app.v3.services.scoring import Totals

BUDDHIST_ERA_OFFSET = 543
PUBLICATION_CATEGORY_CODE = "2"
ZERO = Decimal(0)


class LecturerWorkService:
    def __init__(
        self, work_dao: LecturerWorkDAO, lecturer_dao: LecturerDAO, score_keeper: ScoreKeeper
    ) -> None:
        self.work_dao = work_dao
        self.lecturer_dao = lecturer_dao
        self.score_keeper = score_keeper

    def get_work(
        self, lecturer_id: UUID, actor: Actor, query: LecturerWorkQuery
    ) -> LecturerWorkResponse:
        lecturer = self.lecturer_dao.get_by_id(lecturer_id)
        if lecturer is None:
            raise NotFoundError("Lecturer not found")
        # The route lets in self, viewers and department signers; signers only for their own
        if not (
            actor.is_lecturer(lecturer_id)
            or actor.sees_department(lecturer.department_id)
            or lecturer.department_id in signer_departments(actor)
        ):
            raise ForbiddenError("You may only see the work of lecturers in your department")

        rows = self.work_dao.list_entries(
            lecturer_id,
            academic_year_from=query.academic_year_from,
            academic_year_to=query.academic_year_to,
            category_code=query.category,
        )
        evidence_counts = self.work_dao.count_evidence_by_entry([row.entry.id for row in rows])

        publications: list[tuple[WorkPublicationResponse, int]] = []
        if query.category in (None, PUBLICATION_CATEGORY_CODE):
            # B.E. and C.E. differ by a constant offset, so the bounds convert directly:
            # a B.E. lower bound is still the lower bound once converted to C.E.
            year_from_ce = _to_common_era(query.academic_year_from)
            year_to_ce = _to_common_era(query.academic_year_to)
            publications = [
                (
                    WorkPublicationResponse(
                        publication_id=publication.publication_id,
                        title=publication.title,
                        publication_year=publication.publication_year,
                        academic_year=_to_buddhist_era(publication.publication_year),
                        venue=publication.venue,
                        doi=publication.doi,
                        author_order=author_order,
                        verification_status=publication.verification_status,
                    ),
                    _to_buddhist_era(publication.publication_year),
                )
                for publication, author_order in self.work_dao.list_publications(
                    lecturer_id,
                    publication_year_from=year_from_ce,
                    publication_year_to=year_to_ce,
                )
                if publication.publication_year is not None
            ]

        years = self._group_by_year(rows, publications, evidence_counts)

        all_years = set(self.work_dao.list_entry_years(lecturer_id)) | {
            year + BUDDHIST_ERA_OFFSET for year in self.work_dao.list_publication_years(lecturer_id)
        }
        category_name = (
            None if query.category is None else self.work_dao.get_category_name(query.category)
        )
        return LecturerWorkResponse(
            lecturer_id=lecturer.lecturer_id,
            lecturer_name_th=lecturer.name_th,
            filters=LecturerWorkFilters(
                academic_year_from=query.academic_year_from,
                academic_year_to=query.academic_year_to,
                category=query.category,
                category_name_th=category_name,
            ),
            years=years,
            total=len(rows) + len(publications),
            available_years=sorted(all_years, reverse=True),
            rounds=self._rounds(lecturer_id, query),
        )

    def _rounds(self, lecturer_id: UUID, query: LecturerWorkQuery) -> list[WorkRound]:
        pairs = self.work_dao.list_rounds(lecturer_id)
        # A closed round before the lecturer's first sheet is not a missed round: they were
        # probably not on staff yet. Open rounds always show, so a new lecturer sees what to do.
        # The first sheet is looked for in every round, not only the filtered years.
        starts = [r.period_start for r, submission in pairs if submission is not None]
        first_start = min(starts) if starts else None
        year_from, year_to = query.academic_year_from, query.academic_year_to
        return [
            self._round(evaluation_round, submission)
            for evaluation_round, submission in pairs
            if (year_from is None or evaluation_round.academic_year >= year_from)
            and (year_to is None or evaluation_round.academic_year <= year_to)
            and (
                submission is not None
                or evaluation_round.is_open
                or (first_start is not None and evaluation_round.period_start >= first_start)
            )
        ]

    def _round(self, evaluation_round: EvaluationRound, submission: Submission | None) -> WorkRound:
        rubric = self.score_keeper.rubric_of_round(evaluation_round)
        version = rubric.version
        sheet = None
        if submission is not None:
            totals = self.score_keeper.totals(submission, rubric)
            sheet = WorkRoundSubmission(
                submission_id=submission.id,
                status=submission.status,
                categories=[
                    WorkRoundCategory(
                        code=category.code,
                        name_th=category.name_th,
                        cap=category.cap,
                        raw_score=totals.categories.get(category.id, (ZERO, ZERO))[0],
                        capped_score=totals.categories.get(category.id, (ZERO, ZERO))[1],
                        cuts=_cuts(category, rubric, totals),
                    )
                    for category in rubric.categories
                ],
                raw_total=totals.raw_total,
                capped_total=totals.capped_total,
                teaching_credits=totals.teaching_credits,
            )
        return WorkRound(
            round_id=evaluation_round.id,
            name_th=evaluation_round.name_th,
            academic_year=evaluation_round.academic_year,
            semester=evaluation_round.semester,
            period_start=evaluation_round.period_start,
            period_end=evaluation_round.period_end,
            submit_due_at=evaluation_round.submit_due_at,
            is_open=evaluation_round.is_open,
            min_required=version.min_required,
            min_teaching_credits=version.min_teaching_credits,
            overall_cap=version.overall_cap,
            submission=sheet,
        )

    @staticmethod
    def _group_by_year(
        rows: list[WorkEntryRow],
        publications: list[tuple[WorkPublicationResponse, int]],
        evidence_counts: dict[UUID, int],
    ) -> list[WorkYearGroup]:
        year_categories: dict[int, dict[str, WorkCategoryGroup]] = {}
        for row in rows:
            categories = year_categories.setdefault(row.round.academic_year, {})
            group = categories.setdefault(
                row.category.code,
                WorkCategoryGroup(
                    code=row.category.code,
                    name_th=row.category.name_th,
                    entries=[],
                    total_score=ZERO,
                ),
            )
            entry = _entry(row, evidence_counts.get(row.entry.id, 0))
            group.entries.append(entry)
            group.total_score += entry.score

        year_publications: dict[int, list[WorkPublicationResponse]] = {}
        for publication, academic_year in publications:
            year_publications.setdefault(academic_year, []).append(publication)

        all_years = set(year_categories) | set(year_publications)
        return [
            WorkYearGroup(
                academic_year=year,
                categories=list(year_categories.get(year, {}).values()),
                publications=year_publications.get(year, []),
                total_score=sum(
                    (group.total_score for group in year_categories.get(year, {}).values()), ZERO
                ),
            )
            for year in sorted(all_years, reverse=True)
        ]


def _cuts(category: RubricCategory, rubric: Rubric, totals: Totals) -> list[WorkRoundCut]:
    """Each cap in this category that cut points. A section's own cut is what its entries and
    its (already capped) child sections added up to, minus what it counts for; the category's
    cut is what its top sections counted for, minus the category's capped score."""
    sections = [
        s for s in rubric.sections if s.category_id == category.id and s.id in totals.sections
    ]
    ids = {s.id for s in sections}
    cuts: list[WorkRoundCut] = []
    for section in sections:
        if section.cap is None:
            continue
        raw, counted = totals.sections[section.id]
        children_cut = sum(
            (
                totals.sections[c.id][0] - totals.sections[c.id][1]
                for c in sections
                if c.parent_id == section.id
            ),
            ZERO,
        )
        before = raw - children_cut
        if before > counted:
            cuts.append(
                WorkRoundCut(
                    level="section",
                    code=section.code,
                    name_th=section.name_th,
                    cap=section.cap,
                    before_cap=before,
                    counted=counted,
                )
            )
    top = sum(
        (
            totals.sections[s.id][1]
            for s in sections
            if s.parent_id is None or s.parent_id not in ids
        ),
        ZERO,
    )
    counted = totals.categories.get(category.id, (ZERO, ZERO))[1]
    if top > counted:
        cuts.append(
            WorkRoundCut(
                level="category",
                code=category.code,
                name_th=category.name_th,
                cap=category.cap,
                before_cap=top,
                counted=counted,
            )
        )
    return cuts


def _entry(row: WorkEntryRow, evidence_count: int) -> WorkEntryResponse:
    return WorkEntryResponse(
        entry_id=row.entry.id,
        submission_id=row.submission.id,
        submission_status=row.submission.status,
        round_id=row.round.id,
        round_name_th=row.round.name_th,
        academic_year=row.round.academic_year,
        semester=row.round.semester,
        section_code=row.section.code,
        section_name_th=row.section.name_th,
        item_label_th=row.item.label_th,
        title=row.entry.title,
        course_code=row.entry.course_code,
        quantity=row.entry.quantity,
        score=row.entry.score,
        evidence_count=evidence_count,
        publication_id=row.entry.publication_id,
    )


def _to_buddhist_era(year: int | None) -> int | None:
    return None if year is None else year + BUDDHIST_ERA_OFFSET


def _to_common_era(year: int | None) -> int | None:
    return None if year is None else year - BUDDHIST_ERA_OFFSET

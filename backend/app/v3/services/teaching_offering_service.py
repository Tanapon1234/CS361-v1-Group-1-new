"""Teaching offerings: a course a lecturer taught in one term, kept as the lecturer's own
data and attached to a submission line (the line side is in EntryService).

Who may do what: the owner and an admin manage an offering; staff of the owner's own
department may too, but what staff create or change stays "pending" (confirmed_by_owner is
false) until the owner confirms it, the same rule as a staff-drafted line (#292). Only the
owner confirms. Executive, department signers and an assigned reviewer can read, never edit.
"""

from uuid import UUID

from sqlalchemy.exc import IntegrityError, OperationalError

from app.core.exceptions import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ServiceUnavailableError,
    UnauthorizedError,
)
from app.v2.models.enums import AccountKind
from app.v2.models.lecturer import Lecturer
from app.v2.models.teaching_offering import TeachingOffering
from app.v3.daos.lecturer_dao import LecturerDAO
from app.v3.daos.teaching_offering_dao import TeachingOfferingDAO
from app.v3.dtos.common import PageMeta, PageResponse
from app.v3.dtos.teaching_offering_dto import (
    TeachingOfferingCreateRequest,
    TeachingOfferingListQuery,
    TeachingOfferingResponse,
    TeachingOfferingUpdateRequest,
    schedule_json,
)
from app.v3.security import Actor, Role
from app.v3.services.access import signer_departments
from app.v3.services.db_errors import is_foreign_key_violation, is_unique_violation
from app.v3.services.workflow import EDITABLE_STATUSES

_DUPLICATE = "This lecturer already has this course and section in this term"


class TeachingOfferingService:
    def __init__(self, offering_dao: TeachingOfferingDAO, lecturer_dao: LecturerDAO) -> None:
        self.offering_dao = offering_dao
        self.lecturer_dao = lecturer_dao

    def list_offerings(
        self, lecturer_id: UUID, actor: Actor, query: TeachingOfferingListQuery
    ) -> PageResponse[TeachingOfferingResponse]:
        owner = self._require_lecturer(lecturer_id)
        self._require_view(actor, lecturer_id, owner)
        try:
            items, total = self.offering_dao.find_page(
                lecturer_id,
                academic_year=query.academic_year,
                term=query.term,
                limit=query.limit,
                offset=query.offset,
            )
        except OperationalError as exc:
            raise ServiceUnavailableError("Database is unreachable") from exc
        return PageResponse[TeachingOfferingResponse](
            items=[TeachingOfferingResponse.model_validate(item) for item in items],
            meta=PageMeta(total=total, limit=query.limit, offset=query.offset),
        )

    def create_offering(
        self, lecturer_id: UUID, actor: Actor, data: TeachingOfferingCreateRequest
    ) -> TeachingOfferingResponse:
        owner = self._require_lecturer(lecturer_id)
        self._require_manage(actor, lecturer_id, owner)
        if actor.lecturer_id is None:
            raise UnauthorizedError("Sign in as a lecturer")
        try:
            self._require_not_duplicate(
                lecturer_id,
                data.academic_year,
                data.term,
                data.course_code,
                data.section_no,
                exclude_id=None,
            )
            offering = self.offering_dao.add(
                TeachingOffering(
                    lecturer_id=lecturer_id,
                    entered_by=actor.lecturer_id,
                    confirmed_by_owner=actor.is_lecturer(lecturer_id),
                    schedule=schedule_json(data.schedule),
                    **data.model_dump(exclude={"schedule"}),
                )
            )
        except IntegrityError as exc:
            if is_unique_violation(exc):
                raise ConflictError(_DUPLICATE) from exc
            raise
        except OperationalError as exc:
            raise ServiceUnavailableError("Database is unreachable") from exc
        return TeachingOfferingResponse.model_validate(offering)

    def get_offering(self, offering_id: UUID, actor: Actor) -> TeachingOfferingResponse:
        offering = self._require_offering(offering_id)
        self._require_view(
            actor, offering.lecturer_id, self._require_lecturer(offering.lecturer_id)
        )
        return TeachingOfferingResponse.model_validate(offering)

    def update_offering(
        self, offering_id: UUID, actor: Actor, data: TeachingOfferingUpdateRequest
    ) -> TeachingOfferingResponse:
        offering = self._require_offering(offering_id)
        owner = self._require_lecturer(offering.lecturer_id)
        self._require_manage(actor, offering.lecturer_id, owner)
        values = data.model_dump(exclude_unset=True)
        if data.schedule is not None:
            values["schedule"] = schedule_json(data.schedule)
        # The weekly schedule plays no part in the score, so it may change on any sheet. The
        # edit form sends every field, so compare with what is stored, not with what was sent.
        changed = {key for key, value in values.items() if getattr(offering, key) != value}
        schedule_only = changed <= {"schedule"}
        try:
            claim = self.offering_dao.get_claiming_entry(offering.id)
            if claim is not None and not schedule_only:
                if claim[1].status not in EDITABLE_STATUSES:
                    raise ConflictError(
                        f"This offering is on a sheet that is {claim[1].status}; it can no "
                        "longer change"
                    )
                if "academic_year" in values and values["academic_year"] != offering.academic_year:
                    raise ConflictError("Remove it from its line before changing the year")
            merged = offering.model_dump() | values
            if merged["term"] is not None:
                self._require_not_duplicate(
                    offering.lecturer_id,
                    merged["academic_year"],
                    merged["term"],
                    merged["course_code"],
                    merged["section_no"],
                    exclude_id=offering.id,
                )
            # A change by anyone but the owner needs the owner's confirmation again
            values["confirmed_by_owner"] = actor.is_lecturer(offering.lecturer_id)
            offering = self.offering_dao.update(offering, values)
        except IntegrityError as exc:
            if is_unique_violation(exc):
                raise ConflictError(_DUPLICATE) from exc
            raise
        except OperationalError as exc:
            raise ServiceUnavailableError("Database is unreachable") from exc
        return TeachingOfferingResponse.model_validate(offering)

    def confirm_offering(self, offering_id: UUID, actor: Actor) -> TeachingOfferingResponse:
        """Only the owner confirms a staff-made offering; staff cannot confirm their own."""
        offering = self._require_offering(offering_id)
        if not actor.is_lecturer(offering.lecturer_id):
            raise ForbiddenError("Only the lecturer who taught it can confirm an offering")
        if not offering.confirmed_by_owner:
            offering = self.offering_dao.update(offering, {"confirmed_by_owner": True})
        return TeachingOfferingResponse.model_validate(offering)

    def delete_offering(self, offering_id: UUID, actor: Actor) -> None:
        offering = self._require_offering(offering_id)
        self._require_manage(
            actor, offering.lecturer_id, self._require_lecturer(offering.lecturer_id)
        )
        try:
            if self.offering_dao.get_claiming_entry(offering.id) is not None:
                raise ConflictError("This offering is claimed on a workload sheet")
            self.offering_dao.delete(offering)
        except IntegrityError as exc:
            if is_foreign_key_violation(exc):
                raise ConflictError("This offering is claimed on a workload sheet") from exc
            raise
        except OperationalError as exc:
            raise ServiceUnavailableError("Database is unreachable") from exc

    # --- helpers ------------------------------------------------------------------

    def _require_not_duplicate(
        self,
        lecturer_id: UUID,
        academic_year: int,
        term: int,
        course_code: str,
        section_no: str | None,
        *,
        exclude_id: UUID | None,
    ) -> None:
        duplicate = self.offering_dao.find_same_term(
            lecturer_id, academic_year, term, course_code, section_no, exclude_id=exclude_id
        )
        if duplicate is not None:
            raise ConflictError(_DUPLICATE)

    def _require_offering(self, offering_id: UUID) -> TeachingOffering:
        offering = self.offering_dao.get_by_id(offering_id)
        if offering is None:
            raise NotFoundError("Teaching offering not found")
        return offering

    def _require_lecturer(self, lecturer_id: UUID) -> Lecturer:
        lecturer = self.lecturer_dao.get_by_id(lecturer_id)
        # a staff account (018) teaches nothing, so it has no offerings either
        if lecturer is None or lecturer.kind == AccountKind.STAFF:
            raise NotFoundError("Lecturer not found")
        return lecturer

    def _caller_department(self, actor: Actor) -> int | None:
        if actor.lecturer_id is None:
            return None
        caller = self.lecturer_dao.get_by_id(actor.lecturer_id)
        return caller.department_id if caller is not None and caller.is_active else None

    def _is_staff_of(self, actor: Actor, owner: Lecturer) -> bool:
        return (
            actor.has_any(Role.STAFF)
            and owner.department_id is not None
            and self._caller_department(actor) == owner.department_id
        )

    def _require_view(self, actor: Actor, owner_id: UUID, owner: Lecturer) -> None:
        if (
            actor.is_lecturer(owner_id)
            or actor.has_any(Role.EXECUTIVE)  # admin counts as every role
            or (
                owner.department_id is not None and owner.department_id in signer_departments(actor)
            )
            or any(reviewee == owner_id for reviewee, _ in actor.reviewing)
            or self._is_staff_of(actor, owner)
        ):
            return
        raise ForbiddenError("You may not see this lecturer's teaching offerings")

    def _require_manage(self, actor: Actor, owner_id: UUID, owner: Lecturer) -> None:
        if (
            actor.is_lecturer(owner_id)
            or Role.ADMIN in actor.roles
            or self._is_staff_of(actor, owner)
        ):
            return
        raise ForbiddenError(
            "Only the lecturer, staff of their department, or an admin can change this"
        )

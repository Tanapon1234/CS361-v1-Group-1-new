"""Teaching offering rules with mocked DAOs (V4 #354)."""

from decimal import Decimal
from unittest.mock import MagicMock, create_autospec
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError
from app.v2.models.enums import PositionCode, SubmissionStatus
from app.v2.models.lecturer import Lecturer
from app.v2.models.submission import Submission, SubmissionEntry
from app.v2.models.teaching_offering import TeachingOffering
from app.v3.daos.lecturer_dao import LecturerDAO
from app.v3.daos.teaching_offering_dao import TeachingOfferingDAO
from app.v3.dtos.teaching_offering_dto import (
    ScheduleSlot,
    TeachingOfferingCreateRequest,
    TeachingOfferingListQuery,
    TeachingOfferingUpdateRequest,
)
from app.v3.security import Actor, HeldPosition, Role
from app.v3.services.teaching_offering_service import TeachingOfferingService

OWNER = Lecturer(name_th="เจ้าของ", email="o@x.th", department_id=1)
STAFF_SAME = Lecturer(name_th="เจ้าหน้าที่", email="s@x.th", department_id=1)
STAFF_OTHER = Lecturer(name_th="เจ้าหน้าที่อื่น", email="t@x.th", department_id=2)
EXECUTIVE = Lecturer(name_th="หัวหน้า", email="e@x.th", department_id=1)
REVIEWER = Lecturer(name_th="ผู้ตรวจ", email="r@x.th", department_id=1)
STRANGER = Lecturer(name_th="คนอื่น", email="x@x.th", department_id=1)
ADMIN = Lecturer(name_th="แอดมิน", email="a@x.th", department_id=3)

LECTURERS = {
    lecturer.lecturer_id: lecturer
    for lecturer in (OWNER, STAFF_SAME, STAFF_OTHER, EXECUTIVE, REVIEWER, STRANGER, ADMIN)
}


def actor(lecturer: Lecturer, *roles: Role, **kwargs: object) -> Actor:
    return Actor(lecturer.lecturer_id, frozenset({Role.LECTURER, *roles}), **kwargs)


OWNER_ACTOR = actor(OWNER)
STAFF_SAME_ACTOR = actor(STAFF_SAME, Role.STAFF)
STAFF_OTHER_ACTOR = actor(STAFF_OTHER, Role.STAFF)
EXECUTIVE_ACTOR = actor(EXECUTIVE, Role.EXECUTIVE)
REVIEWER_ACTOR = actor(REVIEWER, Role.REVIEWER, reviewing=frozenset({(OWNER.lecturer_id, 1)}))
STRANGER_ACTOR = actor(STRANGER)
ADMIN_ACTOR = actor(ADMIN, Role.ADMIN)
CHAIR_OTHER_DEPARTMENT = actor(
    STRANGER, positions=frozenset({HeldPosition(PositionCode.DEPT_CHAIR, 2)})
)

CREATE = TeachingOfferingCreateRequest(academic_year=2567, term=1, course_code="CS361")


@pytest.fixture
def offering_dao() -> MagicMock:
    dao = create_autospec(TeachingOfferingDAO, instance=True)
    dao.add.side_effect = lambda entity: entity
    dao.update.side_effect = lambda entity, values: entity.sqlmodel_update(values) or entity
    dao.find_same_term.return_value = None
    dao.get_claiming_entry.return_value = None
    dao.find_page.return_value = ([], 0)
    return dao


@pytest.fixture
def service(offering_dao: MagicMock) -> TeachingOfferingService:
    lecturer_dao = create_autospec(LecturerDAO, instance=True)
    lecturer_dao.get_by_id.side_effect = LECTURERS.get
    return TeachingOfferingService(offering_dao, lecturer_dao)


def stored(offering_dao: MagicMock, **overrides: object) -> TeachingOffering:
    values: dict[str, object] = {
        "lecturer_id": OWNER.lecturer_id,
        "entered_by": OWNER.lecturer_id,
        "academic_year": 2567,
        "term": 1,
        "course_code": "CS361",
    }
    offering = TeachingOffering(**(values | overrides))
    offering_dao.get_by_id.return_value = offering
    return offering


def claimed_by_sheet(offering_dao: MagicMock, status: SubmissionStatus) -> None:
    offering_dao.get_claiming_entry.return_value = (
        SubmissionEntry(submission_id=uuid4(), item_id=1, entered_by=OWNER.lecturer_id),
        Submission(round_id=1, lecturer_id=OWNER.lecturer_id, status=status, department_snapshot=1),
    )


# --- create ----------------------------------------------------------------------------


def test_owner_creates_a_confirmed_offering(
    service: TeachingOfferingService, offering_dao: MagicMock
) -> None:
    result = service.create_offering(OWNER.lecturer_id, OWNER_ACTOR, CREATE)

    assert result.confirmed_by_owner is True
    assert result.entered_by == OWNER.lecturer_id
    assert result.term == 1


def test_staff_of_the_same_department_creates_a_pending_offering(
    service: TeachingOfferingService,
) -> None:
    result = service.create_offering(OWNER.lecturer_id, STAFF_SAME_ACTOR, CREATE)

    assert result.confirmed_by_owner is False
    assert result.entered_by == STAFF_SAME.lecturer_id
    assert result.lecturer_id == OWNER.lecturer_id


def test_admin_creates_a_pending_offering_for_anyone(service: TeachingOfferingService) -> None:
    result = service.create_offering(OWNER.lecturer_id, ADMIN_ACTOR, CREATE)

    assert result.confirmed_by_owner is False


@pytest.mark.parametrize(
    "caller", [STAFF_OTHER_ACTOR, EXECUTIVE_ACTOR, REVIEWER_ACTOR, STRANGER_ACTOR]
)
def test_others_cannot_create_an_offering_for_a_lecturer(
    service: TeachingOfferingService, offering_dao: MagicMock, caller: Actor
) -> None:
    with pytest.raises(ForbiddenError):
        service.create_offering(OWNER.lecturer_id, caller, CREATE)

    offering_dao.add.assert_not_called()


def test_creating_for_an_unknown_lecturer_is_not_found(service: TeachingOfferingService) -> None:
    with pytest.raises(NotFoundError):
        service.create_offering(uuid4(), ADMIN_ACTOR, CREATE)


def test_the_same_course_and_section_in_the_same_term_is_a_conflict(
    service: TeachingOfferingService, offering_dao: MagicMock
) -> None:
    offering_dao.find_same_term.return_value = object()

    with pytest.raises(ConflictError, match="this term"):
        service.create_offering(OWNER.lecturer_id, OWNER_ACTOR, CREATE)

    offering_dao.add.assert_not_called()


def test_a_new_offering_needs_a_term() -> None:
    with pytest.raises(ValueError, match="term"):
        TeachingOfferingCreateRequest.model_validate({"academic_year": 2567, "course_code": "X"})


# --- read ------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "caller", [OWNER_ACTOR, STAFF_SAME_ACTOR, EXECUTIVE_ACTOR, ADMIN_ACTOR, REVIEWER_ACTOR]
)
def test_these_callers_can_list_a_lecturers_offerings(
    service: TeachingOfferingService, caller: Actor
) -> None:
    result = service.list_offerings(OWNER.lecturer_id, caller, TeachingOfferingListQuery())

    assert result.meta.total == 0


@pytest.mark.parametrize("caller", [STAFF_OTHER_ACTOR, STRANGER_ACTOR, CHAIR_OTHER_DEPARTMENT])
def test_others_cannot_list_a_lecturers_offerings(
    service: TeachingOfferingService, caller: Actor
) -> None:
    with pytest.raises(ForbiddenError):
        service.list_offerings(OWNER.lecturer_id, caller, TeachingOfferingListQuery())


def test_a_reviewer_not_assigned_to_the_lecturer_cannot_read(
    service: TeachingOfferingService,
) -> None:
    other_reviewer = actor(REVIEWER, Role.REVIEWER, reviewing=frozenset({(uuid4(), 1)}))

    with pytest.raises(ForbiddenError):
        service.list_offerings(OWNER.lecturer_id, other_reviewer, TeachingOfferingListQuery())


def test_get_unknown_offering_is_not_found(
    service: TeachingOfferingService, offering_dao: MagicMock
) -> None:
    offering_dao.get_by_id.return_value = None

    with pytest.raises(NotFoundError):
        service.get_offering(uuid4(), OWNER_ACTOR)


# --- update, confirm, delete -----------------------------------------------------------


def test_owner_update_keeps_it_confirmed(
    service: TeachingOfferingService, offering_dao: MagicMock
) -> None:
    stored(offering_dao, confirmed_by_owner=False)

    result = service.update_offering(
        uuid4(), OWNER_ACTOR, TeachingOfferingUpdateRequest(section_no="1")
    )

    assert result.confirmed_by_owner is True
    assert result.section_no == "1"


def test_staff_update_needs_the_owner_to_confirm_again(
    service: TeachingOfferingService, offering_dao: MagicMock
) -> None:
    stored(offering_dao, confirmed_by_owner=True)

    result = service.update_offering(
        uuid4(), STAFF_SAME_ACTOR, TeachingOfferingUpdateRequest(section_no="1")
    )

    assert result.confirmed_by_owner is False


@pytest.mark.parametrize(
    "caller", [STAFF_OTHER_ACTOR, EXECUTIVE_ACTOR, REVIEWER_ACTOR, STRANGER_ACTOR]
)
def test_others_cannot_update_or_delete_an_offering(
    service: TeachingOfferingService, offering_dao: MagicMock, caller: Actor
) -> None:
    stored(offering_dao)

    with pytest.raises(ForbiddenError):
        service.update_offering(uuid4(), caller, TeachingOfferingUpdateRequest(section_no="1"))
    with pytest.raises(ForbiddenError):
        service.delete_offering(uuid4(), caller)

    offering_dao.update.assert_not_called()
    offering_dao.delete.assert_not_called()


def test_an_offering_on_a_submitted_sheet_cannot_change(
    service: TeachingOfferingService, offering_dao: MagicMock
) -> None:
    stored(offering_dao)
    claimed_by_sheet(offering_dao, SubmissionStatus.SUBMITTED)

    with pytest.raises(ConflictError, match="submitted"):
        service.update_offering(uuid4(), OWNER_ACTOR, TeachingOfferingUpdateRequest(title="x"))


def test_the_schedule_of_an_offering_on_a_submitted_sheet_can_change(
    service: TeachingOfferingService, offering_dao: MagicMock
) -> None:
    stored(offering_dao)
    claimed_by_sheet(offering_dao, SubmissionStatus.SENT_TO_FACULTY)
    slot = ScheduleSlot(weekday=2, start="13:30", end="15:00", room="LC5-S204")

    result = service.update_offering(
        uuid4(), OWNER_ACTOR, TeachingOfferingUpdateRequest(schedule=[slot])
    )

    assert [s.model_dump() for s in result.schedule] == [
        {"weekday": 2, "start": "13:30", "end": "15:00", "room": "LC5-S204"}
    ]


def test_the_full_edit_form_with_only_a_new_schedule_passes_on_a_submitted_sheet(
    service: TeachingOfferingService, offering_dao: MagicMock
) -> None:
    stored(offering_dao, section_no="1", credits=Decimal("3.00"))
    claimed_by_sheet(offering_dao, SubmissionStatus.DEPT_APPROVED)
    form = TeachingOfferingUpdateRequest(
        academic_year=2567,
        term=1,
        course_code="CS361",
        section_no="1",
        credits=3,
        schedule=[ScheduleSlot(weekday=1, start="09:30", end="11:00")],
    )

    assert len(service.update_offering(uuid4(), OWNER_ACTOR, form).schedule) == 1

    with pytest.raises(ConflictError, match="dept_approved"):
        service.update_offering(uuid4(), OWNER_ACTOR, form.model_copy(update={"section_no": "2"}))


def test_the_year_of_a_claimed_offering_cannot_change(
    service: TeachingOfferingService, offering_dao: MagicMock
) -> None:
    stored(offering_dao)
    claimed_by_sheet(offering_dao, SubmissionStatus.DRAFT)

    with pytest.raises(ConflictError, match="year"):
        service.update_offering(
            uuid4(), OWNER_ACTOR, TeachingOfferingUpdateRequest(academic_year=2568)
        )


def test_update_into_an_existing_term_is_a_conflict(
    service: TeachingOfferingService, offering_dao: MagicMock
) -> None:
    stored(offering_dao)
    offering_dao.find_same_term.return_value = object()

    with pytest.raises(ConflictError, match="this term"):
        service.update_offering(uuid4(), OWNER_ACTOR, TeachingOfferingUpdateRequest(term=2))


def test_an_offering_without_a_term_can_be_edited_and_skips_the_duplicate_check(
    service: TeachingOfferingService, offering_dao: MagicMock
) -> None:
    stored(offering_dao, term=None)

    service.update_offering(uuid4(), OWNER_ACTOR, TeachingOfferingUpdateRequest(title="x"))

    offering_dao.find_same_term.assert_not_called()


def test_only_the_owner_confirms(service: TeachingOfferingService, offering_dao: MagicMock) -> None:
    stored(offering_dao, confirmed_by_owner=False, entered_by=STAFF_SAME.lecturer_id)

    for caller in (STAFF_SAME_ACTOR, ADMIN_ACTOR, EXECUTIVE_ACTOR):
        with pytest.raises(ForbiddenError):
            service.confirm_offering(uuid4(), caller)
    result = service.confirm_offering(uuid4(), OWNER_ACTOR)

    assert result.confirmed_by_owner is True


def test_deleting_a_claimed_offering_is_a_conflict(
    service: TeachingOfferingService, offering_dao: MagicMock
) -> None:
    stored(offering_dao)
    claimed_by_sheet(offering_dao, SubmissionStatus.DRAFT)

    with pytest.raises(ConflictError, match="claimed"):
        service.delete_offering(uuid4(), OWNER_ACTOR)

    offering_dao.delete.assert_not_called()


def test_owner_deletes_an_unclaimed_offering(
    service: TeachingOfferingService, offering_dao: MagicMock
) -> None:
    offering = stored(offering_dao)

    service.delete_offering(uuid4(), OWNER_ACTOR)

    offering_dao.delete.assert_called_once_with(offering)


# --- weekly schedule (#381) ------------------------------------------------------------


def test_create_stores_the_schedule_in_weekday_and_time_order(
    service: TeachingOfferingService, offering_dao: MagicMock
) -> None:
    data = TeachingOfferingCreateRequest(
        academic_year=2567,
        term=1,
        course_code="CS223",
        schedule=[
            {"weekday": 4, "start": "13:30", "end": "15:00", "room": " "},
            {"weekday": 2, "start": "13:30:00", "end": "15:00", "room": "LC5-S204"},
        ],
    )

    service.create_offering(OWNER.lecturer_id, OWNER_ACTOR, data)

    assert offering_dao.add.call_args.args[0].schedule == [
        {"weekday": 2, "start": "13:30", "end": "15:00", "room": "LC5-S204"},
        {"weekday": 4, "start": "13:30", "end": "15:00", "room": None},
    ]


def test_a_new_offering_has_an_empty_schedule(
    service: TeachingOfferingService, offering_dao: MagicMock
) -> None:
    assert service.create_offering(OWNER.lecturer_id, OWNER_ACTOR, CREATE).schedule == []


@pytest.mark.parametrize(
    "slot",
    [
        {"weekday": 2, "start": "15:00", "end": "13:30"},
        {"weekday": 2, "start": "13:30", "end": "13:30"},
        {"weekday": 0, "start": "09:00", "end": "10:30"},
        {"weekday": 8, "start": "09:00", "end": "10:30"},
        {"weekday": 2, "start": "25:00", "end": "26:00"},
    ],
)
def test_an_invalid_slot_is_rejected(slot: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        TeachingOfferingCreateRequest(
            academic_year=2567, term=1, course_code="CS361", schedule=[slot]
        )


def test_the_schedule_cannot_be_set_to_null() -> None:
    with pytest.raises(ValidationError):
        TeachingOfferingUpdateRequest(schedule=None)

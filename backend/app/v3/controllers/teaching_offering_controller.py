"""Teaching offerings of one lecturer, and one offering by id."""

from typing import Annotated

from fastapi import APIRouter, Query, status

from app.v3.controllers.params import LecturerId, TeachingOfferingId
from app.v3.dependencies import CurrentActorDep, TeachingOfferingServiceDep
from app.v3.dtos.common import PageResponse
from app.v3.dtos.teaching_offering_dto import (
    TeachingOfferingCreateRequest,
    TeachingOfferingListQuery,
    TeachingOfferingResponse,
    TeachingOfferingUpdateRequest,
)

router = APIRouter(tags=["teaching-offerings"])


@router.get("/lecturers/{lecturer_id}/teaching-offerings")
def list_teaching_offerings(
    lecturer_id: LecturerId,
    query: Annotated[TeachingOfferingListQuery, Query()],
    actor: CurrentActorDep,
    service: TeachingOfferingServiceDep,
) -> PageResponse[TeachingOfferingResponse]:
    """The lecturer, an admin or executive, a department head or committee member and staff of
    the lecturer's department, and a reviewer assigned to them."""
    return service.list_offerings(lecturer_id, actor, query)


@router.post("/lecturers/{lecturer_id}/teaching-offerings", status_code=status.HTTP_201_CREATED)
def create_teaching_offering(
    lecturer_id: LecturerId,
    data: TeachingOfferingCreateRequest,
    actor: CurrentActorDep,
    service: TeachingOfferingServiceDep,
) -> TeachingOfferingResponse:
    """The lecturer, an admin, or staff of the lecturer's department (the offering then waits
    for the lecturer to confirm it)."""
    return service.create_offering(lecturer_id, actor, data)


@router.get("/teaching-offerings/{offering_id}")
def get_teaching_offering(
    offering_id: TeachingOfferingId, actor: CurrentActorDep, service: TeachingOfferingServiceDep
) -> TeachingOfferingResponse:
    return service.get_offering(offering_id, actor)


@router.patch("/teaching-offerings/{offering_id}")
def update_teaching_offering(
    offering_id: TeachingOfferingId,
    data: TeachingOfferingUpdateRequest,
    actor: CurrentActorDep,
    service: TeachingOfferingServiceDep,
) -> TeachingOfferingResponse:
    """The lecturer, an admin, or staff of the lecturer's department. Not once the sheet that
    claims it has left draft / returned."""
    return service.update_offering(offering_id, actor, data)


@router.post("/teaching-offerings/{offering_id}/confirm")
def confirm_teaching_offering(
    offering_id: TeachingOfferingId, actor: CurrentActorDep, service: TeachingOfferingServiceDep
) -> TeachingOfferingResponse:
    """Only the lecturer who taught it."""
    return service.confirm_offering(offering_id, actor)


@router.delete("/teaching-offerings/{offering_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_teaching_offering(
    offering_id: TeachingOfferingId, actor: CurrentActorDep, service: TeachingOfferingServiceDep
) -> None:
    """The lecturer, an admin, or staff of the lecturer's department; 409 while a line claims it."""
    service.delete_offering(offering_id, actor)

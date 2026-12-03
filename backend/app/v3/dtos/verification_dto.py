"""A reviewer's verdict on a publication or an evidence file, and the review queues."""

from datetime import datetime
from typing import Self
from uuid import UUID

from pydantic import Field, model_validator

from app.v2.models.enums import SubmissionStatus, VerificationStatus
from app.v3.dtos.base import RequestDTO, ResponseDTO
from app.v3.dtos.common import PageQuery


class VerificationPutRequest(RequestDTO):
    status: VerificationStatus
    note: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def rejection_needs_a_reason(self) -> Self:
        if self.status is VerificationStatus.REJECTED and not self.note:
            raise ValueError("Say why it is rejected (note)")
        return self


class VerificationResponse(ResponseDTO):
    verification_status: VerificationStatus
    verification_note: str | None
    verified_by: UUID | None
    verified_at: datetime | None


class PublicationVerificationResponse(VerificationResponse):
    claimed: bool = Field(
        description="A workload sheet line claims this publication, so a reviewer checks it. "
        "Until then its `pending` status means nothing to the lecturer."
    )


class VerificationQueueQuery(PageQuery):
    status: VerificationStatus = VerificationStatus.PENDING


class PublicationQueueItem(ResponseDTO):
    publication_id: int
    title: str
    publication_year: int | None
    venue: str | None
    doi: str | None
    authors: list[str]
    verification_status: VerificationStatus
    verification_note: str | None
    created_at: datetime | None


class EvidenceQueueItem(ResponseDTO):
    evidence_id: UUID
    file_name: str
    label: str | None
    entry_id: UUID
    entry_title: str | None
    submission_id: UUID
    owner_id: UUID
    owner_name_th: str
    verification_status: VerificationStatus
    verification_note: str | None
    created_at: datetime


class ReviewAssignmentItem(ResponseDTO):
    """One lecturer the caller reviews in one round, and where their sheet stands."""

    round_id: int
    reviewee_id: UUID
    reviewee_name_th: str
    submission_id: UUID | None
    submission_status: SubmissionStatus | None

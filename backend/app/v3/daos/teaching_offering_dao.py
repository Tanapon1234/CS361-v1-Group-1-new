from abc import ABC, abstractmethod
from collections.abc import Mapping, Sequence
from typing import Any
from uuid import UUID

from app.v2.models.submission import Submission, SubmissionEntry
from app.v2.models.teaching_offering import TeachingOffering


class TeachingOfferingDAO(ABC):
    @abstractmethod
    def get_by_id(self, offering_id: UUID) -> TeachingOffering | None: ...

    @abstractmethod
    def find_page(
        self,
        lecturer_id: UUID,
        *,
        academic_year: int | None,
        term: int | None,
        limit: int,
        offset: int,
    ) -> tuple[Sequence[TeachingOffering], int]:
        """One lecturer's offerings, newest year first."""

    @abstractmethod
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
        """The offering of the same course and section in the same term, if there is one."""

    @abstractmethod
    def add(self, offering: TeachingOffering) -> TeachingOffering: ...

    @abstractmethod
    def update(self, offering: TeachingOffering, values: Mapping[str, Any]) -> TeachingOffering: ...

    @abstractmethod
    def delete(self, offering: TeachingOffering) -> None: ...

    @abstractmethod
    def get_claiming_entry(
        self, offering_id: UUID, *, exclude_entry_id: UUID | None = None
    ) -> tuple[SubmissionEntry, Submission] | None:
        """The submission line that claims the offering, with its submission."""

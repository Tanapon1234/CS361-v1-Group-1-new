"""Who is calling: roles (docs/v2/permissions.md) and the caller object services receive."""

from collections.abc import Iterable
from dataclasses import dataclass, field
from enum import StrEnum
from uuid import UUID

from app.v2.models.enums import PositionCode


class Role(StrEnum):
    LECTURER = "lecturer"
    STAFF = "staff"
    REVIEWER = "reviewer"
    EXECUTIVE = "executive"
    ADMIN = "admin"


#: Roles an admin grants from the app (user_role). The others are not granted: `lecturer` is
#: implicit, `staff` is the account's kind (018, a staff account is not a lecturer), `reviewer`
#: is derived from an active reviewer_assignment, and `executive` is the department head,
#: derived from holding EXECUTIVE_POSITION today.
GRANTABLE_ROLES = frozenset({Role.ADMIN})

#: The single department's head: whoever holds this position today is `executive`.
EXECUTIVE_POSITION = PositionCode.DEPT_CHAIR

#: Roles that may see everyone's data (not change it). Reviewer is deliberately excluded
#: (V4 #291 follow-up): a reviewer is a plain lecturer except for the verification queue
#: of lecturers assigned to them (reviewer_assignment) — not a general "see everyone" role.
VIEW_ALL_ROLES = frozenset({Role.STAFF, Role.EXECUTIVE, Role.ADMIN})


def roles_from_names(names: Iterable[str]) -> frozenset[Role]:
    """Cognito groups / X-Dev-Roles values that are roles; anything else is ignored."""
    known = {role.value for role in Role}
    return frozenset(Role(name.strip()) for name in names if name.strip() in known)


@dataclass(frozen=True, slots=True)
class HeldPosition:
    position: PositionCode
    department_id: int | None


@dataclass(frozen=True, slots=True)
class Actor:
    """The caller. `lecturer_id` is None only for a dev-header script acting by role alone.

    `positions` are the member_position rows held today (they decide signing and assessing).
    `reviewing` are the active reviewer assignments (they decide which sheets a reviewer reads).
    """

    lecturer_id: UUID | None
    roles: frozenset[Role]
    positions: frozenset[HeldPosition] = field(default_factory=frozenset)
    #: (reviewee lecturer_id, round_id) pairs this caller reviews right now: they may read
    #: that lecturer's sheet in that round and verdict it (V4 #335)
    reviewing: frozenset[tuple[UUID, int]] = field(default_factory=frozenset)
    #: A staff account's department (018, #399): staff see only that department's data
    department_id: int | None = None

    def has_any(self, *roles: Role) -> bool:
        """Admin counts as every role."""
        return Role.ADMIN in self.roles or any(role in self.roles for role in roles)

    @property
    def views_all(self) -> bool:
        return self.has_any(*VIEW_ALL_ROLES)

    def sees_department(self, department_id: int | None) -> bool:
        """Sees this department's data: executive or admin anywhere, staff only in their own."""
        if self.has_any(Role.EXECUTIVE):
            return True
        return (
            Role.STAFF in self.roles
            and self.department_id is not None
            and department_id == self.department_id
        )

    def is_lecturer(self, lecturer_id: UUID) -> bool:
        return self.lecturer_id is not None and self.lecturer_id == lecturer_id

    def holds(self, position: PositionCode, department_id: int | None = None) -> bool:
        """Holds `position` (in `department_id`, when given) today."""
        return any(
            held.position is position
            and (department_id is None or held.department_id == department_id)
            for held in self.positions
        )

    def department_ids_with(self, *positions: PositionCode) -> frozenset[int]:
        """Departments where the caller holds any of `positions`."""
        return frozenset(
            held.department_id
            for held in self.positions
            if held.position in positions and held.department_id is not None
        )

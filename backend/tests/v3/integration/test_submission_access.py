"""A lecturer cannot read another lecturer's workload submission, over HTTP against a real
PostgreSQL. The rule itself (`can_view_submission`) has unit tests; this checks the router,
the service wiring and the rule together.

How to run it: see support.py in this folder.
"""

from fastapi.testclient import TestClient

from tests.v3.integration.support import ok, requires_database

pytestmark = requires_database

V3 = "/api/v3"


def as_lecturer(lecturer_id: str) -> dict[str, str]:
    # The test client sends X-Dev-Roles: admin by default; clear it so the caller is a
    # plain lecturer, or every check below would pass for the wrong reason.
    return {"X-Lecturer-Id": lecturer_id, "X-Dev-Roles": ""}


def test_lecturer_cannot_read_another_lecturers_submission(api: TestClient) -> None:
    dept = ok(api.post(f"{V3}/departments", json={"code": "CS", "name_th": "คอม"}), 201)

    def lecturer(name: str) -> str:
        body = {
            "name_th": name,
            "email": f"{name}@x.ac.th",
            "department_id": dept["id"],
            "rank": "ผู้ช่วยศาสตราจารย์",
        }
        return ok(api.post(f"{V3}/lecturers", json=body), 201)["lecturer_id"]

    owner, other = lecturer("owner"), lecturer("other")

    version = ok(api.post(f"{V3}/rubric-versions", json={"code": "2568-r1"}), 201)
    rnd = ok(
        api.post(
            f"{V3}/rounds",
            json={
                "rubric_version_id": version["id"],
                "name_th": "รอบ 1/2568",
                "period_start": "2025-01-01",
                "period_end": "2025-06-30",
                "salary_effective_on": "2025-10-01",
                "academic_year": 2568,
                "is_open": True,
            },
        ),
        201,
    )
    sub = ok(
        api.post(f"{V3}/submissions", json={"round_id": rnd["id"]}, headers=as_lecturer(owner)),
        201,
    )
    mine = ok(
        api.post(f"{V3}/submissions", json={"round_id": rnd["id"]}, headers=as_lecturer(other)),
        201,
    )
    url = f"{V3}/submissions/{sub['id']}"

    # The owner can read it, so a 403 below is about who asks, not a broken submission
    assert ok(api.get(url, headers=as_lecturer(owner)))["lecturer_id"] == owner

    for path in ("", "/summary", "/totals", "/entries", "/approvals", "/pdf"):
        denied = ok(api.get(url + path, headers=as_lecturer(other)), 403)
        assert denied["detail"] == "You may not see this submission", path

    # No lecturer at all: not signed in
    ok(api.get(url, headers={"X-Dev-Roles": ""}), 401)

    # Asking for the owner's list returns only the caller's own submissions
    listed = ok(api.get(f"{V3}/submissions?lecturer_id={owner}", headers=as_lecturer(other)))
    assert [item["id"] for item in listed["items"]] == [mine["id"]]

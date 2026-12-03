"""Teaching offerings over HTTP against a real PostgreSQL (V4 #354): who may do what, the
pending-until-confirmed rule, and the claim rules of a submission line.

How to run it: see support.py in this folder.
"""

from fastapi.testclient import TestClient

from tests.v3.integration.support import as_, ok, requires_database

pytestmark = requires_database

API = "/api/v3"
NO_ROLES = {"X-Dev-Roles": ""}


def test_teaching_offering_flow(api: TestClient) -> None:
    dept = ok(api.post(f"{API}/departments", json={"code": "CS", "name_th": "คอม"}), 201)
    other_dept = ok(api.post(f"{API}/departments", json={"code": "IT", "name_th": "ไอที"}), 201)

    def lecturer(name: str, department_id: int) -> str:
        body = {"name_th": name, "email": f"{name}@x.ac.th", "department_id": department_id}
        return ok(api.post(f"{API}/lecturers", json=body), 201)["lecturer_id"]

    owner = lecturer("owner", dept["id"])
    staff = lecturer("staff", dept["id"])
    staff_elsewhere = lecturer("staffelsewhere", other_dept["id"])
    plain = lecturer("plain", dept["id"])

    def lecturer_headers(who: str) -> dict[str, str]:
        return as_(who) | NO_ROLES

    def staff_headers(who: str) -> dict[str, str]:
        return as_(who) | {"X-Dev-Roles": "staff"}

    # --- an open round of academic year 2568, one item to claim ---
    version = ok(api.post(f"{API}/rubric-versions", json={"code": "2568-r1"}), 201)
    category = ok(
        api.post(
            f"{API}/rubric-versions/{version['id']}/categories",
            json={"code": "1", "name_th": "งานสอน", "cap": 900, "sort_order": 10},
        ),
        201,
    )
    section = ok(
        api.post(
            f"{API}/rubric-categories/{category['id']}/sections",
            json={"code": "1.1", "name_th": "วิชาบรรยาย", "sort_order": 20},
        ),
        201,
    )
    item = ok(
        api.post(
            f"{API}/rubric-sections/{section['id']}/items",
            json={"label_th": "วิชา", "weight": 1.0, "unit": "course"},
        ),
        201,
    )
    rnd = ok(
        api.post(
            f"{API}/rounds",
            json={
                "rubric_version_id": version["id"],
                "name_th": "รอบ 2568",
                "period_start": "2025-01-01",
                "period_end": "2025-12-31",
                "salary_effective_on": "2025-10-01",
                "academic_year": 2568,
                "is_open": True,
            },
        ),
        201,
    )
    sheet = ok(
        api.post(
            f"{API}/submissions", json={"round_id": rnd["id"]}, headers=lecturer_headers(owner)
        ),
        201,
    )
    entries = f"{API}/submissions/{sheet['id']}/entries"
    offerings = f"{API}/lecturers/{owner}/teaching-offerings"
    body = {"academic_year": 2568, "term": 1, "course_code": "CS361", "section_no": "1"}

    # --- create: the owner confirmed at once, staff of the department pending ---
    mine = ok(api.post(offerings, json=body, headers=lecturer_headers(owner)), 201)
    assert mine["confirmed_by_owner"] is True
    assert mine["schedule"] == []
    ok(api.post(offerings, json=body, headers=lecturer_headers(owner)), 409)  # same term
    ok(api.post(offerings, json={**body, "term": 4}, headers=lecturer_headers(owner)), 422)
    drafted = ok(api.post(offerings, json={**body, "term": 2}, headers=staff_headers(staff)), 201)
    assert drafted["confirmed_by_owner"] is False
    assert drafted["entered_by"] == staff
    ok(api.post(offerings, json={**body, "term": 3}, headers=staff_headers(staff_elsewhere)), 403)
    ok(api.post(offerings, json={**body, "term": 3}, headers=lecturer_headers(plain)), 403)

    # --- weekly schedule (#381): stored in weekday order, replaced as a whole, validated ---
    mine_url = f"{API}/teaching-offerings/{mine['id']}"
    tue = {"weekday": 2, "start": "13:30", "end": "15:00", "room": "LC5-S204"}
    thu = {"weekday": 4, "start": "13:30", "end": "15:00", "room": None}
    timed = ok(api.patch(mine_url, json={"schedule": [thu, tue]}, headers=lecturer_headers(owner)))
    assert timed["schedule"] == [tue, thu]
    assert ok(api.get(mine_url, headers=lecturer_headers(owner)))["schedule"] == [tue, thu]
    backwards = {**tue, "start": "15:00", "end": "13:30"}
    ok(api.patch(mine_url, json={"schedule": [backwards]}, headers=lecturer_headers(owner)), 422)
    ok(api.patch(mine_url, json={"schedule": None}, headers=lecturer_headers(owner)), 422)

    # --- read ---
    listed = ok(api.get(offerings, headers=lecturer_headers(owner)))
    assert listed["meta"]["total"] == 2
    assert ok(api.get(f"{offerings}?term=2", headers=lecturer_headers(owner)))["meta"]["total"] == 1
    ok(api.get(offerings, headers=staff_headers(staff)))
    ok(api.get(offerings, headers=staff_headers(staff_elsewhere)), 403)
    ok(api.get(offerings, headers=lecturer_headers(plain)), 403)

    # --- confirm: only the owner ---
    drafted_url = f"{API}/teaching-offerings/{drafted['id']}"
    ok(api.post(f"{drafted_url}/confirm", headers=staff_headers(staff)), 403)
    ok(api.post(f"{drafted_url}/confirm", headers=lecturer_headers(owner)))
    assert ok(api.get(drafted_url, headers=lecturer_headers(owner)))["confirmed_by_owner"] is True
    # a change by staff needs the owner again
    changed = ok(api.patch(drafted_url, json={"title": "ใหม่"}, headers=staff_headers(staff)))
    assert changed["confirmed_by_owner"] is False

    # --- claim rules of a line ---
    line = {"item_id": item["id"], "teaching_offering_id": mine["id"]}
    first = ok(api.post(entries, json=line, headers=lecturer_headers(owner)), 201)
    assert first["teaching_offering_id"] == mine["id"]
    ok(api.post(entries, json=line, headers=lecturer_headers(owner)), 409)  # already claimed
    ok(
        api.post(
            entries,
            json={"item_id": item["id"], "teaching_offering_id": drafted["id"]},
            headers=lecturer_headers(owner),
        ),
        400,
    )  # not confirmed
    wrong_year = ok(
        api.post(offerings, json={**body, "academic_year": 2567}, headers=lecturer_headers(owner)),
        201,
    )
    ok(
        api.post(
            entries,
            json={"item_id": item["id"], "teaching_offering_id": wrong_year["id"]},
            headers=lecturer_headers(owner),
        ),
        400,
    )

    # --- an offering a line claims cannot be deleted; once freed it can ---
    ok(api.delete(mine_url, headers=lecturer_headers(owner)), 409)
    ok(
        api.patch(
            f"{API}/entries/{first['id']}",
            json={"teaching_offering_id": None},
            headers=lecturer_headers(owner),
        )
    )
    ok(api.delete(mine_url, headers=lecturer_headers(plain)), 403)
    ok(api.delete(mine_url, headers=lecturer_headers(owner)), 204)
    ok(api.get(mine_url, headers=lecturer_headers(owner)), 404)

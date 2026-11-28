"""The agreed endpoint list. Adding, removing or renaming an endpoint must update this file.

Path parameters use snake_case here and in code (`{lecturer_id}`); the URLs are the same
as the `{lecturerId}` placeholders in the team's API list.
"""

import pytest
from fastapi import FastAPI

EXPECTED_ENDPOINTS = {
    # lecturer
    ("POST", "/api/v3/lecturers"),
    ("GET", "/api/v3/lecturers"),
    ("GET", "/api/v3/lecturers/{lecturer_id}"),
    ("PATCH", "/api/v3/lecturers/{lecturer_id}"),
    ("POST", "/api/v3/lecturers/{lecturer_id}/activate"),
    ("POST", "/api/v3/lecturers/{lecturer_id}/deactivate"),
    # profile image
    ("POST", "/api/v3/lecturers/{lecturer_id}/profile-image/presign"),
    ("POST", "/api/v3/lecturers/{lecturer_id}/profile-image/complete"),
    ("GET", "/api/v3/lecturers/{lecturer_id}/profile-image"),
    ("DELETE", "/api/v3/lecturers/{lecturer_id}/profile-image"),
    # cv
    ("POST", "/api/v3/lecturers/{lecturer_id}/cv/presign"),
    ("POST", "/api/v3/lecturers/{lecturer_id}/cv/complete"),
    ("GET", "/api/v3/lecturers/{lecturer_id}/cv"),
    ("DELETE", "/api/v3/lecturers/{lecturer_id}/cv"),
    # education
    ("GET", "/api/v3/lecturers/{lecturer_id}/educations"),
    ("POST", "/api/v3/lecturers/{lecturer_id}/educations"),
    ("PATCH", "/api/v3/lecturers/{lecturer_id}/educations/{education_id}"),
    ("DELETE", "/api/v3/lecturers/{lecturer_id}/educations/{education_id}"),
    # research interest (master)
    ("GET", "/api/v3/research-interests"),
    ("POST", "/api/v3/research-interests"),
    ("PATCH", "/api/v3/research-interests/{research_interest_id}"),
    ("DELETE", "/api/v3/research-interests/{research_interest_id}"),
    # research interest (lecturer)
    ("GET", "/api/v3/lecturers/{lecturer_id}/research-interests"),
    ("PUT", "/api/v3/lecturers/{lecturer_id}/research-interests"),
    ("DELETE", "/api/v3/lecturers/{lecturer_id}/research-interests/{research_interest_id}"),
    # publication profile
    ("GET", "/api/v3/lecturers/{lecturer_id}/publication-profiles"),
    ("POST", "/api/v3/lecturers/{lecturer_id}/publication-profiles"),
    ("PATCH", "/api/v3/lecturers/{lecturer_id}/publication-profiles/{publication_profile_id}"),
    ("DELETE", "/api/v3/lecturers/{lecturer_id}/publication-profiles/{publication_profile_id}"),
    # publication
    ("GET", "/api/v3/publications"),
    ("POST", "/api/v3/publications"),
    ("GET", "/api/v3/publications/{publication_id}"),
    ("PATCH", "/api/v3/publications/{publication_id}"),
    ("DELETE", "/api/v3/publications/{publication_id}"),
    # teaching offering (V4 #354)
    ("GET", "/api/v3/lecturers/{lecturer_id}/teaching-offerings"),
    ("POST", "/api/v3/lecturers/{lecturer_id}/teaching-offerings"),
    ("GET", "/api/v3/teaching-offerings/{offering_id}"),
    ("PATCH", "/api/v3/teaching-offerings/{offering_id}"),
    ("DELETE", "/api/v3/teaching-offerings/{offering_id}"),
    ("POST", "/api/v3/teaching-offerings/{offering_id}/confirm"),
    ("GET", "/api/v3/publications/{publication_id}/evidence"),
    ("POST", "/api/v3/publications/{publication_id}/evidence"),
    ("PATCH", "/api/v3/publications/{publication_id}/evidence/{evidence_id}"),
    ("DELETE", "/api/v3/publications/{publication_id}/evidence/{evidence_id}"),
    ("GET", "/api/v3/publications/{publication_id}/evidence/{evidence_id}/content"),
    ("GET", "/api/v3/lecturers/{lecturer_id}/publications"),
    # expertise (master)
    ("GET", "/api/v3/expertise"),
    ("POST", "/api/v3/expertise"),
    ("GET", "/api/v3/expertise/{expertise_id}"),
    ("PATCH", "/api/v3/expertise/{expertise_id}"),
    ("DELETE", "/api/v3/expertise/{expertise_id}"),
    # expertise (lecturer)
    ("GET", "/api/v3/lecturers/{lecturer_id}/expertise"),
    ("PUT", "/api/v3/lecturers/{lecturer_id}/expertise"),
    ("DELETE", "/api/v3/lecturers/{lecturer_id}/expertise/{expertise_id}"),
    # audit log (V3, migration 006)
    ("GET", "/api/v3/audit-log"),
    # verification (V3, migration 005)
    ("GET", "/api/v3/publications/{publication_id}/verification"),
    ("PUT", "/api/v3/publications/{publication_id}/verification"),
    ("GET", "/api/v3/evidence/{evidence_id}/verification"),
    ("PUT", "/api/v3/evidence/{evidence_id}/verification"),
    ("GET", "/api/v3/verifications/publications"),
    ("GET", "/api/v3/verifications/evidence"),
    ("GET", "/api/v3/verifications/assignments"),
    # reviewer assignment (V4 #293, migration 011)
    ("GET", "/api/v3/reviewer-assignments"),
    ("POST", "/api/v3/reviewer-assignments"),
    ("DELETE", "/api/v3/reviewer-assignments/{assignment_id}"),
    ("GET", "/api/v3/user-roles"),
    ("POST", "/api/v3/user-roles"),
    ("DELETE", "/api/v3/user-roles/{lecturer_id}/{role}"),
    # lecturer work by year / category (peer test TC1-TC3)
    ("GET", "/api/v3/lecturers/{lecturer_id}/work"),
    # --- workload (database/data_schema/SemesterReport/api-reference.md) ---
    # me
    ("GET", "/api/v3/me"),
    # department
    ("GET", "/api/v3/departments"),
    ("POST", "/api/v3/departments"),
    ("PATCH", "/api/v3/departments/{department_id}"),
    ("GET", "/api/v3/departments/{department_id}/report"),
    # position (the reference's /faculty-members/{id}/positions, under /lecturers)
    ("GET", "/api/v3/lecturers/{lecturer_id}/positions"),
    ("POST", "/api/v3/lecturers/{lecturer_id}/positions"),
    ("PATCH", "/api/v3/lecturers/{lecturer_id}/positions/{position_id}"),
    ("DELETE", "/api/v3/lecturers/{lecturer_id}/positions/{position_id}"),
    # rubric
    ("GET", "/api/v3/rubric-versions"),
    ("POST", "/api/v3/rubric-versions"),
    ("GET", "/api/v3/rubric-versions/{version_id}"),
    ("PATCH", "/api/v3/rubric-versions/{version_id}"),
    ("GET", "/api/v3/rubric-versions/{version_id}/form"),
    ("GET", "/api/v3/rubric-versions/{version_id}/categories"),
    ("POST", "/api/v3/rubric-versions/{version_id}/categories"),
    ("GET", "/api/v3/rubric-categories/{category_id}/sections"),
    ("POST", "/api/v3/rubric-categories/{category_id}/sections"),
    ("PATCH", "/api/v3/rubric-sections/{section_id}"),
    ("DELETE", "/api/v3/rubric-sections/{section_id}"),
    ("GET", "/api/v3/rubric-sections/{section_id}/items"),
    ("POST", "/api/v3/rubric-sections/{section_id}/items"),
    ("PATCH", "/api/v3/rubric-items/{item_id}"),
    ("DELETE", "/api/v3/rubric-items/{item_id}"),
    # round
    ("GET", "/api/v3/rounds"),
    ("POST", "/api/v3/rounds"),
    ("GET", "/api/v3/rounds/{round_id}"),
    ("PATCH", "/api/v3/rounds/{round_id}"),
    ("GET", "/api/v3/rounds/{round_id}/submissions"),
    ("GET", "/api/v3/rounds/{round_id}/report"),
    # submission
    ("GET", "/api/v3/submissions"),
    ("POST", "/api/v3/submissions"),
    ("GET", "/api/v3/submissions/{submission_id}"),
    ("DELETE", "/api/v3/submissions/{submission_id}"),
    ("GET", "/api/v3/submissions/{submission_id}/summary"),
    ("GET", "/api/v3/submissions/{submission_id}/totals"),
    ("GET", "/api/v3/submissions/{submission_id}/pdf"),
    ("GET", "/api/v3/submissions/{submission_id}/approvals"),
    ("POST", "/api/v3/submissions/{submission_id}/approvals"),
    # entry
    ("GET", "/api/v3/submissions/{submission_id}/entries"),
    ("POST", "/api/v3/submissions/{submission_id}/entries"),
    ("GET", "/api/v3/entries/{entry_id}"),
    ("PATCH", "/api/v3/entries/{entry_id}"),
    ("POST", "/api/v3/entries/{entry_id}/confirm"),
    ("DELETE", "/api/v3/entries/{entry_id}"),
    # assessment
    ("GET", "/api/v3/assessments"),
    ("GET", "/api/v3/entries/{entry_id}/assessments"),
    ("PUT", "/api/v3/entries/{entry_id}/assessments/me"),
    ("DELETE", "/api/v3/entries/{entry_id}/assessments/me"),
    # evidence
    ("GET", "/api/v3/entries/{entry_id}/evidence"),
    ("POST", "/api/v3/entries/{entry_id}/evidence"),
    ("PATCH", "/api/v3/evidence/{evidence_id}"),
    ("GET", "/api/v3/evidence/{evidence_id}/content"),
    ("DELETE", "/api/v3/evidence/{evidence_id}"),
}


@pytest.fixture
def documented_endpoints(app: FastAPI) -> set[tuple[str, str]]:
    return {
        (method.upper(), path)
        for path, operations in app.openapi()["paths"].items()
        if path.startswith("/api/v3/")
        for method in operations
    }


def test_every_agreed_endpoint_exists(documented_endpoints: set[tuple[str, str]]) -> None:
    assert sorted(EXPECTED_ENDPOINTS - documented_endpoints) == []


def test_no_endpoint_outside_the_agreed_list(documented_endpoints: set[tuple[str, str]]) -> None:
    assert sorted(documented_endpoints - EXPECTED_ENDPOINTS) == []


def test_operation_ids_are_unique(app: FastAPI) -> None:
    operation_ids = [
        operation["operationId"]
        for operations in app.openapi()["paths"].values()
        for operation in operations.values()
    ]
    assert len(operation_ids) == len(set(operation_ids))

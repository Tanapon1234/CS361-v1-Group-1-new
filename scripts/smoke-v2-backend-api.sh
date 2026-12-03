#!/usr/bin/env bash
# Smoke test of the deployed FastAPI backend (#201, #416).
#
#   scripts/smoke-v2-backend-api.sh                         # URL from the backend-api stack
#   API_BASE_URL=http://localhost:8000 scripts/smoke-v2-backend-api.sh
#   scripts/smoke-v2-backend-api.sh --save                  # also write evidence/v2/backend-api/
#
# Read-only: only GET requests. Without signing in it checks health, the public faculty pages, and
# that the private API refuses anonymous calls. It then checks dev auth is in the state the deploy
# asked for (DEV_AUTH_HEADER_ENABLED, when set): on, the private API answers to dev headers and is
# checked too; off, dev headers must be refused.
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REGION="${AWS_REGION:-ap-southeast-1}"
API_STACK="${API_STACK:-cs361-v2-backend-api-dev}"

if [[ -z "${API_BASE_URL:-}" ]]; then
  API_BASE_URL="$(aws cloudformation describe-stacks --region "${REGION}" --stack-name "${API_STACK}" \
    --query "Stacks[0].Outputs[?OutputKey=='BackendApiEndpoint'].OutputValue | [0]" --output text)"
fi

run() {
  python3 - "${API_BASE_URL%/}" "${DEV_AUTH_HEADER_ENABLED:-}" <<'PY'
import json
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone

BASE = sys.argv[1]
EXPECT_DEV_AUTH = sys.argv[2]  # "true", "false" or "" (not asserted)
NOBODY = "00000000-0000-0000-0000-000000000000"
failures = 0


def get(path, headers=None):
    request = urllib.request.Request(f"{BASE}{path}", headers=headers or {})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.status, response.headers.get("content-type", ""), json.loads(response.read())
    except urllib.error.HTTPError as error:
        return error.code, error.headers.get("content-type", ""), json.loads(error.read() or b"null")


def check(name, ok, detail=""):
    global failures
    failures += not ok
    print(f"{'PASS' if ok else 'FAIL'} {name}" + (f"  ({detail})" if detail else ""))


print(f"Backend smoke test {BASE} at {datetime.now(timezone.utc).isoformat(timespec='seconds')}")

status, _, body = get("/health")
check("GET /health", status == 200 and body == {"status": "ok"}, f"{status}")
status, _, body = get("/health/ready")
check("GET /health/ready (database reachable)", status == 200, f"{status} {body}")

# Public site (V1): no sign-in
status, _, body = get("/public/v3/faculties?limit=100")
faculty = body.get("data", []) if status == 200 and isinstance(body, dict) else []
check("GET /public/v3/faculties", status == 200 and isinstance(faculty, list), f"{status}, {len(faculty)} lecturers")
if faculty:
    status, _, _ = get(f"/public/v3/faculties/{faculty[0]['id']}")
    check("GET /public/v3/faculties/{id}", status == 200, f"{status}")
status, content_type, _ = get(f"/public/v3/faculties/{NOBODY}")
check("unknown lecturer is 404 problem+json", status == 404 and content_type.startswith("application/problem+json"), f"{status}")

# Private API: anonymous calls are refused
status, content_type, _ = get("/api/v3/me")
check("GET /api/v3/me without sign-in is 401", status == 401 and content_type.startswith("application/problem+json"), f"{status}")

# Dev auth: on only while the deploy wants it (loading data), refused otherwise
ADMIN = {"X-Dev-Roles": "admin"}
status, _, _ = get("/api/v3/departments", ADMIN)
dev_auth = status == 200
print(f"info dev headers are {'accepted' if dev_auth else 'refused'} ({status})")
if EXPECT_DEV_AUTH in ("true", "false"):
    expected = EXPECT_DEV_AUTH == "true"
    check(f"dev auth is {'on' if expected else 'off'} as deployed", dev_auth == expected, f"{status}")

if dev_auth:
    for path in ("/api/v3/departments", "/api/v3/rounds", "/api/v3/rubric-versions", "/api/v3/lecturers?limit=100"):
        status, _, body = get(path, ADMIN)
        count = len(body.get("items", [])) if isinstance(body, dict) else None
        check(f"GET {path} (dev admin)", status == 200 and count is not None, f"{status}, {count} items")
    status, _, rounds = get("/api/v3/rounds", ADMIN)
    for round_ in (rounds.get("items", []) if status == 200 else [])[:1]:
        status, _, _ = get(f"/api/v3/rounds/{round_['id']}/report", ADMIN)
        check(f"GET /api/v3/rounds/{round_['id']}/report (dev admin)", status == 200, f"{status}")

print(f"{'All checks passed' if not failures else f'{failures} check(s) failed'}")
sys.exit(1 if failures else 0)
PY
}

if [[ "${1:-}" == "--save" ]]; then
  OUT_DIR="${ROOT_DIR}/evidence/v2/backend-api"
  mkdir -p "${OUT_DIR}"
  OUT_FILE="${OUT_DIR}/smoke-$(date +%Y%m%d-%H%M%S).txt"
  run | tee "${OUT_FILE}"
  echo "Saved ${OUT_FILE}"
else
  run
fi

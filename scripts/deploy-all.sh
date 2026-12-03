#!/usr/bin/env bash
# One entrypoint for the whole AWS deployment (V5, #320, #416). It only calls the scripts and
# templates that already exist, in dependency order, and stops at the first failure.
#
#   scripts/deploy-all.sh --dry-run             # print the steps and which inputs are missing; no AWS calls
#   scripts/deploy-all.sh                       # deploy everything (needs AWS credentials)
#   scripts/deploy-all.sh --skip foundation     # re-deploy only what changed (comma separated)
#
# Steps: network, foundation, migrations, cognito, backend, data, smoke, frontend. A preflight check runs
# first in a real run: AWS identity and region, required tools, and EXPECTED_AWS_ACCOUNT.
# Inputs (environment variables; none are secrets that belong in git):
#   FOUNDATION_PARAMS     JSON file of ParameterKey/ParameterValue (copy infra/v2/parameters.dev.example.json).
#                         Leave VpcId / PrivateSubnetIds empty to use the network step's VPC; fill them
#                         (and --skip network) to deploy into a VPC that already exists
#   EXPECTED_AWS_ACCOUNT  optional; the run stops if the credentials belong to another account
#   COGNITO_USERS_CSV     optional CSV of accounts for deploy-v2-cognito.sh (git-ignored *.local.csv)
#   FRONTEND_ORIGIN       optional, e.g. https://cs361.vercel.app; allowed by the API's CORS
#   LOAD_DATA             data step: "lecturers" (the 22 V1 lecturers) or "demo" (also the rubric,
#                         rounds and demo sheets); empty skips it. Needs DEV_AUTH_HEADER_ENABLED=true
#   VERCEL_TOKEN          frontend step: set the Vercel variables (with VERCEL_ORG_ID, VERCEL_PROJECT_ID);
#                         without it the step prints them
#   AWS_REGION, PROJECT_NAME, ENVIRONMENT, NETWORK_STACK, FOUNDATION_STACK, API_STACK, COGNITO_STACK
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REGION="${AWS_REGION:-ap-southeast-1}"
PROJECT_NAME="${PROJECT_NAME:-cs361-v2}"
ENVIRONMENT="${ENVIRONMENT:-dev}"
NETWORK_STACK="${NETWORK_STACK:-cs361-v2-network-dev}"
FOUNDATION_STACK="${FOUNDATION_STACK:-cs361-v2-aws-foundation-dev}"
API_STACK="${API_STACK:-cs361-v2-backend-api-dev}"
COGNITO_STACK="${COGNITO_STACK:-cs361-v2-cognito-dev}"
FOUNDATION_PARAMS="${FOUNDATION_PARAMS:-}"
COGNITO_USERS_CSV="${COGNITO_USERS_CSV:-}"
FRONTEND_ORIGIN="${FRONTEND_ORIGIN:-}"
LOAD_DATA="${LOAD_DATA:-}"
VERCEL_TOKEN="${VERCEL_TOKEN:-}"
export DEV_AUTH_HEADER_ENABLED="${DEV_AUTH_HEADER_ENABLED:-true}"
export AWS_REGION="${REGION}" FOUNDATION_STACK API_STACK COGNITO_STACK PROJECT_NAME ENVIRONMENT
if [[ -n "${FRONTEND_ORIGIN}" && -z "${CORS_ALLOW_ORIGINS:-}" ]]; then
  export CORS_ALLOW_ORIGINS="[\"${FRONTEND_ORIGIN}\",\"http://localhost:3000\"]"
fi
# The backend Lambda joins the VPC unless Aurora is an Express cluster (which has no VPC placement)
if [[ -z "${ATTACH_TO_VPC:-}" ]]; then
  export ATTACH_TO_VPC=true
  if [[ -f "${FOUNDATION_PARAMS}" ]] && grep -q '"external-express"' "${FOUNDATION_PARAMS}"; then
    ATTACH_TO_VPC=false
  fi
fi
ALL_STEPS=(network foundation migrations cognito backend data smoke frontend)
VERCEL_VARIABLES=(BACKEND_API_BASE_URL COGNITO_REGION COGNITO_CLIENT_ID)

DRY_RUN=false
SKIP=","
while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) DRY_RUN=true ;;
    --skip) SKIP=",${2:?--skip needs a comma separated list},"; shift ;;
    -h|--help) sed -n '2,22p' "$0"; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done

for name in ${SKIP//,/ }; do
  [[ " ${ALL_STEPS[*]} " == *" ${name} "* ]] || { echo "unknown step in --skip: ${name}" >&2; exit 2; }
done
case "${LOAD_DATA}" in
  ""|lecturers|demo) ;;
  *) echo "LOAD_DATA must be empty, lecturers or demo (got: ${LOAD_DATA})" >&2; exit 2 ;;
esac

skipped() { [[ "${SKIP}" == *",$1,"* ]]; }
missing=0

# need <description> <condition-result>: report a missing input; in a real run it is fatal
need() {
  if [[ "$2" != "ok" ]]; then
    echo "  MISSING: $1"
    missing=$((missing + 1))
  else
    echo "  ok:      $1"
  fi
}
has() { command -v "$1" >/dev/null && echo ok || echo no; }

# Parameters for the foundation stack. An empty VpcId / PrivateSubnetIds (or the example's
# placeholder) is taken from the network stack; a filled one always wins, so an existing
# deployment never moves to another VPC. With --network-check only report whether both are set.
foundation_args() {
  local vpc="" subnets=""
  if [[ "${1:-}" != "--network-check" ]]; then
    vpc="$(output "${NETWORK_STACK}" VpcId)"
    subnets="$(output "${NETWORK_STACK}" PrivateSubnetIds)"
  fi
  python3 - "${FOUNDATION_PARAMS}" "${vpc}" "${subnets}" "${1:-}" <<'PY'
import json, sys
params = {i["ParameterKey"]: i["ParameterValue"] for i in json.load(open(sys.argv[1]))}
network = {"VpcId": sys.argv[2], "PrivateSubnetIds": sys.argv[3]}
unset = [k for k in network if not params.get(k) or "xxxx" in params[k] or "aaaa" in params[k]]
if sys.argv[4] == "--network-check":
    print("no" if unset else "ok")
    sys.exit()
for key in unset:
    if not network[key]:
        sys.exit(f"{key} is empty in FOUNDATION_PARAMS and the network stack has no output for it")
    params[key] = network[key]
for key, value in params.items():
    print(f"{key}={value}")
PY
}

# output <stack> <key>: one CloudFormation output, empty when the stack or key is missing
output() {
  local value
  value="$(aws cloudformation describe-stacks --region "${REGION}" --stack-name "$1" \
    --query "Stacks[0].Outputs[?OutputKey=='$2'].OutputValue | [0]" --output text 2>/dev/null || true)"
  [[ "${value}" == "None" ]] && value=""
  echo "${value}"
}

api_base_url() { echo "${API_BASE_URL:-$(output "${API_STACK}" BackendApiEndpoint)}"; }

# The AWS-side steps that will run decide whether the preflight needs AWS at all
needs_aws() {
  local step
  for step in network foundation migrations cognito backend smoke frontend; do
    skipped "${step}" || return 0
  done
  [[ -z "${API_BASE_URL:-}" ]] && ! skipped data && [[ -n "${LOAD_DATA}" ]]
}

preflight() {
  echo "Preflight"
  local tool
  for tool in python3 curl; do need "${tool} installed" "$(has "${tool}")"; done
  if ! skipped migrations || ! skipped backend || { ! skipped data && [[ -n "${LOAD_DATA}" ]]; }; then
    need "uv installed" "$(has uv)"
  fi
  skipped backend || need "zip installed" "$(has zip)"
  skipped foundation || need "FOUNDATION_PARAMS points to a JSON parameter file" \
    "$([[ -f "${FOUNDATION_PARAMS}" ]] && echo ok || echo no)"
  if ! skipped foundation && skipped network && [[ -f "${FOUNDATION_PARAMS}" ]]; then
    # Skipping network is fine when its stack already exists (a redeploy) or the file names a VPC
    local vpc_ok
    vpc_ok="$(foundation_args --network-check)"
    if [[ "${vpc_ok}" != "ok" ]] && ! ${DRY_RUN} && [[ -n "$(output "${NETWORK_STACK}" VpcId)" ]]; then
      vpc_ok=ok
    fi
    need "a VPC: VpcId and PrivateSubnetIds in FOUNDATION_PARAMS, or the ${NETWORK_STACK} stack" "${vpc_ok}"
  fi
  if ! skipped data && [[ -n "${LOAD_DATA}" ]]; then
    need "DEV_AUTH_HEADER_ENABLED=true while loading data (the loaders act as admin through dev headers)" \
      "$([[ "${DEV_AUTH_HEADER_ENABLED}" == "true" ]] && echo ok || echo no)"
  fi
  if ${DRY_RUN} || ! needs_aws; then
    return
  fi
  need "aws CLI installed" "$(has aws)"
  (( missing == 0 )) || return
  local account
  account="$(aws sts get-caller-identity --query Account --output text)" || {
    echo "  MISSING: AWS credentials (aws sts get-caller-identity failed)"
    missing=$((missing + 1))
    return
  }
  echo "  ok:      AWS account ${account}, region ${REGION}"
  if [[ -n "${EXPECTED_AWS_ACCOUNT:-}" && "${account}" != "${EXPECTED_AWS_ACCOUNT}" ]]; then
    echo "  MISSING: credentials are for ${account}, EXPECTED_AWS_ACCOUNT is ${EXPECTED_AWS_ACCOUNT}"
    missing=$((missing + 1))
  fi
}

load_data() {
  local url
  url="$(api_base_url)"
  [[ -n "${url}" ]] || { echo "No API endpoint: deploy the backend first or set API_BASE_URL" >&2; return 1; }
  (cd "${ROOT_DIR}/backend" && uv run python -m scripts.import_v1_lecturers --base-url "${url}")
  if [[ "${LOAD_DATA}" == "demo" ]]; then
    (cd "${ROOT_DIR}/backend" && uv run python -m scripts.seed_workload_demo --base-url "${url}")
  fi
}

vercel_value() {
  case "$1" in
    BACKEND_API_BASE_URL) api_base_url ;;
    COGNITO_REGION) echo "${REGION}" ;;
    COGNITO_CLIENT_ID) output "${COGNITO_STACK}" WebClientId ;;
  esac
}

frontend() {
  local name value
  for name in "${VERCEL_VARIABLES[@]}"; do
    value="$(vercel_value "${name}")"
    if [[ -z "${value}" ]]; then
      echo "  ${name}: no value yet (its stack is not deployed), left unchanged"
    elif [[ -n "${VERCEL_TOKEN}" ]]; then
      # Replace, not add: `vercel env add` refuses a name that already exists
      (cd "${ROOT_DIR}/frontend" \
        && { npx --yes vercel env rm "${name}" production --yes --token "${VERCEL_TOKEN}" >/dev/null 2>&1 || true; } \
        && printf '%s' "${value}" | npx --yes vercel env add "${name}" production --token "${VERCEL_TOKEN}" >/dev/null)
      echo "  ${name} set on Vercel (production)"
    else
      echo "  ${name}=${value}"
    fi
  done
  if [[ -z "${VERCEL_TOKEN}" ]]; then
    echo "  Set these in Vercel (Project Settings -> Environment Variables), or rerun with VERCEL_TOKEN"
  else
    echo "  Redeploy the frontend on Vercel so the new values are used"
  fi
  [[ -n "${FRONTEND_ORIGIN}" ]] || echo "  Set FRONTEND_ORIGIN (and WebAllowedOrigins in FOUNDATION_PARAMS) to the Vercel URL so the API and uploads accept it"
}

run_step() {
  case "$1" in
    network)
      aws cloudformation deploy --region "${REGION}" --stack-name "${NETWORK_STACK}" \
        --template-file "${ROOT_DIR}/infra/v2/network.yaml" \
        --parameter-overrides ProjectName="${PROJECT_NAME}" Environment="${ENVIRONMENT}" \
        --no-fail-on-empty-changeset
      ;;
    foundation)
      local args
      args="$(foundation_args)" || return 1
      mapfile -t params <<< "${args}"
      aws cloudformation deploy --region "${REGION}" --stack-name "${FOUNDATION_STACK}" \
        --template-file "${ROOT_DIR}/infra/v2/aws-foundation.yaml" \
        --capabilities CAPABILITY_NAMED_IAM --parameter-overrides "${params[@]}" \
        --no-fail-on-empty-changeset
      ;;
    migrations)
      (cd "${ROOT_DIR}/backend" && uv run python -m scripts.apply_migrations --seeds \
        --cluster-arn "$(output "${FOUNDATION_STACK}" DBClusterArn)" \
        --secret-arn "$(output "${FOUNDATION_STACK}" DBSecretArn)" \
        --database "$(output "${FOUNDATION_STACK}" DBName)" --region "${REGION}")
      ;;
    cognito)
      "${ROOT_DIR}/scripts/deploy-v2-cognito.sh" ${COGNITO_USERS_CSV:+"${COGNITO_USERS_CSV}"}
      ;;
    backend) "${ROOT_DIR}/scripts/deploy-v2-backend-api.sh" ;;
    data)
      if [[ -z "${LOAD_DATA}" ]]; then
        echo "  LOAD_DATA not set: no data loaded"
      else
        load_data
      fi
      ;;
    smoke) "${ROOT_DIR}/scripts/smoke-v2-backend-api.sh" ;;
    frontend) frontend ;;
  esac
}

describe_step() {
  case "$1" in
    network)
      echo "aws cloudformation deploy ${NETWORK_STACK}  <- infra/v2/network.yaml (VPC, 2 private subnets, route table; no NAT)"
      ;;
    foundation)
      echo "aws cloudformation deploy ${FOUNDATION_STACK}  <- infra/v2/aws-foundation.yaml (Aurora, S3, IAM)"
      ;;
    migrations)
      echo "python -m scripts.apply_migrations --seeds via RDS Data API  <- database/migrations/*.sql, then database/seeds/*.sql (only unapplied files run)"
      ;;
    cognito)
      echo "scripts/deploy-v2-cognito.sh ${COGNITO_USERS_CSV}  <- infra/v2/cognito.yaml"
      ;;
    backend)
      echo "scripts/deploy-v2-backend-api.sh  <- builds the Lambda zip, deploys infra/v2/backend-api.yaml (AttachToVpc=${ATTACH_TO_VPC}, DevAuthHeaderEnabled=${DEV_AUTH_HEADER_ENABLED}${CORS_ALLOW_ORIGINS:+, CORS ${CORS_ALLOW_ORIGINS}})"
      ;;
    data)
      case "${LOAD_DATA}" in
        "") echo "no data loaded (set LOAD_DATA=lecturers or demo)" ;;
        lecturers) echo "scripts.import_v1_lecturers --base-url <API>  <- build/v1/serving/faculties (22 lecturers)" ;;
        demo) echo "scripts.import_v1_lecturers, then scripts.seed_workload_demo --base-url <API>  <- lecturers, rubric 2567-r1, rounds, demo sheets" ;;
      esac
      ;;
    smoke)
      echo "scripts/smoke-v2-backend-api.sh  <- read-only GET checks against the deployed API"
      ;;
    frontend)
      echo "Vercel variables ${VERCEL_VARIABLES[*]} from the stack outputs ($([[ -n "${VERCEL_TOKEN}" ]] && echo "set with VERCEL_TOKEN" || echo "printed; set VERCEL_TOKEN to set them"))"
      ;;
  esac
}

echo "Region ${REGION}, project ${PROJECT_NAME}, environment ${ENVIRONMENT}"
${DRY_RUN} && echo "DRY RUN: no AWS calls"
preflight
if (( missing > 0 )); then
  echo "${missing} input(s) missing; $(${DRY_RUN} && echo "a real run would fail" || echo "nothing was deployed")"
  exit 1
fi

index=0
for step in "${ALL_STEPS[@]}"; do
  index=$((index + 1))
  if skipped "${step}"; then
    echo "[${index}/${#ALL_STEPS[@]}] ${step}: skipped"
    continue
  fi
  echo "[${index}/${#ALL_STEPS[@]}] ${step}"
  if ${DRY_RUN}; then
    echo "  $(describe_step "${step}")"
  else
    run_step "${step}"
  fi
done

if ! ${DRY_RUN} && ! skipped backend && [[ "${DEV_AUTH_HEADER_ENABLED}" == "true" ]]; then
  echo "WARNING: the API accepts dev headers (DEV_AUTH_HEADER_ENABLED=true). Once the data is loaded and"
  echo "         Cognito users exist, redeploy it off:"
  echo "         DEV_AUTH_HEADER_ENABLED=false scripts/deploy-all.sh --skip foundation,migrations,cognito,data"
fi
echo "Done."

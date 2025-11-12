#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
SUPABASE_ROOT=$(cd "${SCRIPT_DIR}/.." && pwd)
DEFAULT_ENV_FILE="${SUPABASE_ROOT}/.env.local"
ENV_FILE="${DEFAULT_ENV_FILE}"
DEPLOY=false
STACK_STARTED=false
DENO_VERSION_PIN="2.1.4"
FUNCTION_DIR="${SUPABASE_ROOT}/functions/notify-tyre-update"

usage() {
  cat <<'EOF'
Usage: run-workflow.sh [--env-file <path>] [--deploy]

Automates the Supabase workflow:
  1. Starts the local Supabase stack (excluding storage, studio).
  2. Resets the database and runs pgTAP SQL tests.
  3. Ensures the Deno toolchain is available and executes edge function tests.
  4. With --deploy, pushes migrations and deploys edge functions to the linked Supabase project.

Options:
  --env-file <path>  Path to the environment file that contains Supabase credentials (default: supabase/.env.local).
  --deploy           After local verification, push migrations and deploy edge functions to the remote project.
  -h, --help         Show this help message and exit.
EOF
}

log() {
  printf '[supabase-workflow] %s\n' "$*"
}

err() {
  printf '[supabase-workflow][error] %s\n' "$*" >&2
}

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    err "Command '$1' is required but not found."
    exit 1
  fi
}

cleanup() {
  if $STACK_STARTED; then
    log "Stopping Supabase stack"
    if ! (cd "${SUPABASE_ROOT}" && supabase stop >/dev/null 2>&1); then
      err "Failed to stop Supabase stack"
    fi
  fi
}

trap cleanup EXIT INT TERM

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env-file)
      shift
      if [[ $# -eq 0 ]]; then
        err "--env-file requires a value"
        exit 1
      fi
      ENV_FILE="$(cd "${SUPABASE_ROOT}" && realpath "$1")"
      ;;
    --deploy)
      DEPLOY=true
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      err "Unknown option: $1"
      usage
      exit 1
      ;;
  esac
  shift
done

require_cmd supabase

log "Starting Supabase local stack"
(cd "${SUPABASE_ROOT}" && supabase start --exclude studio >/dev/null)
STACK_STARTED=true

log "Resetting local database"
(cd "${SUPABASE_ROOT}" && supabase db reset --local)

log "Running pgTAP SQL tests"
(cd "${SUPABASE_ROOT}" && supabase db test)

if [[ -d "${SUPABASE_ROOT}/.deno/bin" ]]; then
  export PATH="${SUPABASE_ROOT}/.deno/bin:${PATH}"
fi

if ! command -v deno >/dev/null 2>&1; then
  log "Installing Deno ${DENO_VERSION_PIN} via scripts/install-deno.sh"
  (cd "${SUPABASE_ROOT}" && DENO_VERSION="${DENO_VERSION_PIN}" bash scripts/install-deno.sh)
  export PATH="${SUPABASE_ROOT}/.deno/bin:${PATH}"
else
  log "Using existing Deno: $(deno --version | head -n 1)"
fi

log "Running edge function tests"
(cd "${FUNCTION_DIR}" && deno task test)

if $DEPLOY; then
  if [[ -f "${ENV_FILE}" ]]; then
    log "Loading environment variables from ${ENV_FILE}"
    set -a
    # shellcheck disable=SC1090
    source "${ENV_FILE}"
    set +a
  else
    log "Environment file ${ENV_FILE} not found; using existing shell environment"
  fi

  if [[ -d "${SUPABASE_ROOT}/.deno/bin" ]]; then
    export PATH="${SUPABASE_ROOT}/.deno/bin:${PATH}"
  fi

  REQUIRED_VARS=(
    SUPABASE_ACCESS_TOKEN
    SUPABASE_PROJECT_REF
    SUPABASE_URL
    SUPABASE_DB_URL
    SUPABASE_SERVICE_ROLE_KEY
    EXPO_PUSH_ENDPOINT
    EXPO_ACCESS_TOKEN
    PUSH_EDGE_AUTH_TOKEN
  )

  for var in "${REQUIRED_VARS[@]}"; do
    if [[ -z "${!var:-}" ]]; then
      err "Required variable '$var' is missing or empty."
      exit 1
    fi
  done

  export SUPABASE_ACCESS_TOKEN

  log "Pushing migrations to project ${SUPABASE_PROJECT_REF}"
  (cd "${SUPABASE_ROOT}" && supabase db push --db-url "${SUPABASE_DB_URL}" --yes)

  log "Deploying signup-customer edge function"
  (cd "${SUPABASE_ROOT}" && supabase functions deploy signup-customer --project-ref "${SUPABASE_PROJECT_REF}")

  log "Deploying notify-tyre-update edge function"
  (cd "${SUPABASE_ROOT}" && supabase functions deploy notify-tyre-update --project-ref "${SUPABASE_PROJECT_REF}")
fi

log "Workflow completed successfully"

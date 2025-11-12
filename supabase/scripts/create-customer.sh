#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
SUPABASE_DIR=$(cd "${SCRIPT_DIR}/.." && pwd)
REPO_ROOT=$(cd "${SUPABASE_DIR}/.." && pwd)

MOBILE_ENV="${REPO_ROOT}/mobile-app/.env.local"
ADMIN_ENV="${REPO_ROOT}/admin-panel/.env.local"
SUPABASE_ENV="${SUPABASE_DIR}/.env.supabase.local"

load_env_file() {
  local file="$1"
  if [[ -f "$file" ]]; then
    # shellcheck disable=SC1090
    set -a; source "$file"; set +a
  fi
}

load_env_file "$MOBILE_ENV"
load_env_file "$ADMIN_ENV"
load_env_file "$SUPABASE_ENV"

SUPABASE_URL=${SUPABASE_URL:-${NEXT_PUBLIC_SUPABASE_URL:-}}
SUPABASE_SERVICE_ROLE_KEY=${SUPABASE_SERVICE_ROLE_KEY:-}

SUPABASE_PUBLISHABLE_KEY=${EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:-${NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:-${PUBLIC_SUPABASE_PUBLISHABLE_KEY:-}}}

require_env() {
  local var_name="$1"
  local description="$2"
  if [[ -z "${!var_name:-}" ]]; then
    echo "Missing required environment variable: ${var_name}. ${description}" >&2
    exit 1
  fi
}

require_env SUPABASE_URL "Provide this in .env.supabase.local or NEXT_PUBLIC_SUPABASE_URL."
require_env SUPABASE_SERVICE_ROLE_KEY "Set in .env.supabase.local for local runs."
require_env SUPABASE_PUBLISHABLE_KEY "Expose via EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY."

CUSTOMER_EMAIL=${CUSTOMER_EMAIL:-alice@example.com}
CUSTOMER_PASSWORD=${CUSTOMER_PASSWORD:-secret123}
CUSTOMER_FIRST_NAME=${CUSTOMER_FIRST_NAME:-Alice}
CUSTOMER_LAST_NAME=${CUSTOMER_LAST_NAME:-Example}
CUSTOMER_CAR_REG=${CUSTOMER_CAR_REG:-ABC123}

ADMIN_EMAIL=${ADMIN_EMAIL:-admin@example.com}
ADMIN_PASSWORD=${ADMIN_PASSWORD:-AdminPassword123!}
ADMIN_FIRST_NAME=${ADMIN_FIRST_NAME:-Admin}
ADMIN_LAST_NAME=${ADMIN_LAST_NAME:-User}

cleanup_files() {
  [[ -n "${CUSTOMER_RESPONSE_FILE:-}" && -f "${CUSTOMER_RESPONSE_FILE}" ]] && rm -f "${CUSTOMER_RESPONSE_FILE}"
  [[ -n "${ADMIN_RESPONSE_FILE:-}" && -f "${ADMIN_RESPONSE_FILE}" ]] && rm -f "${ADMIN_RESPONSE_FILE}"
}
trap cleanup_files EXIT

CUSTOMER_PAYLOAD=$(cat <<JSON
{
  "email": "${CUSTOMER_EMAIL}",
  "password": "${CUSTOMER_PASSWORD}",
  "firstName": "${CUSTOMER_FIRST_NAME}",
  "lastName": "${CUSTOMER_LAST_NAME}",
  "carRegistration": "${CUSTOMER_CAR_REG}",
  "notificationsEnabled": true
}
JSON
)

echo "→ Creating demo customer ${CUSTOMER_EMAIL}"
CUSTOMER_RESPONSE_FILE=$(mktemp)
CUSTOMER_STATUS=$(curl -sS -o "${CUSTOMER_RESPONSE_FILE}" -w "%{http_code}" \
  -X POST "${SUPABASE_URL%/}/functions/v1/signup-customer" \
  -H "Authorization: Bearer ${SUPABASE_PUBLISHABLE_KEY}" \
  -H "apikey: ${SUPABASE_PUBLISHABLE_KEY}" \
  -H "Content-Type: application/json" \
  -d "${CUSTOMER_PAYLOAD}")

if [[ "$CUSTOMER_STATUS" == "200" || "$CUSTOMER_STATUS" == "201" ]]; then
  echo "✓ Customer created"
elif [[ "$CUSTOMER_STATUS" == "409" ]]; then
  echo "ℹ Customer already exists, ensuring confirmation state"
else
  echo "✗ Failed to create customer (HTTP ${CUSTOMER_STATUS})" >&2
  cat "${CUSTOMER_RESPONSE_FILE}" >&2
  exit 1
fi

docker exec -i supabase_db_reward_autopic psql -U postgres -d postgres <<SQL
update auth.users
set email_confirmed_at = now()
where email = '${CUSTOMER_EMAIL}';
SQL

ADMIN_PAYLOAD=$(cat <<JSON
{
  "email": "${ADMIN_EMAIL}",
  "password": "${ADMIN_PASSWORD}",
  "email_confirm": true,
  "app_metadata": { "role": "employee" },
  "user_metadata": {
    "first_name": "${ADMIN_FIRST_NAME}",
    "last_name": "${ADMIN_LAST_NAME}"
  }
}
JSON
)

echo "→ Provisioning admin-panel user ${ADMIN_EMAIL}"
ADMIN_RESPONSE_FILE=$(mktemp)
ADMIN_STATUS=$(curl -sS -o "${ADMIN_RESPONSE_FILE}" -w "%{http_code}" \
  -X POST "${SUPABASE_URL%/}/auth/v1/admin/users" \
  -H "Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}" \
  -H "apikey: ${SUPABASE_SERVICE_ROLE_KEY}" \
  -H "Content-Type: application/json" \
  -d "${ADMIN_PAYLOAD}")

if [[ "$ADMIN_STATUS" == "200" || "$ADMIN_STATUS" == "201" ]]; then
  echo "✓ Admin user created"
elif [[ "$ADMIN_STATUS" == "409" ]]; then
  echo "ℹ Admin user already exists, updating credentials"
  ADMIN_USER_ID=$(docker exec -i supabase_db_reward_autopic psql -U postgres -d postgres -t -c "select id from auth.users where email = '${ADMIN_EMAIL}' limit 1;" | tr -d '[:space:]')
  if [[ -z "$ADMIN_USER_ID" ]]; then
    echo "✗ Unable to locate existing admin user in database" >&2
    cat "${ADMIN_RESPONSE_FILE}" >&2
    exit 1
  fi

  ADMIN_UPDATE_PAYLOAD=$(cat <<JSON
{
  "password": "${ADMIN_PASSWORD}",
  "email_confirm": true,
  "app_metadata": { "role": "employee" },
  "user_metadata": {
    "first_name": "${ADMIN_FIRST_NAME}",
    "last_name": "${ADMIN_LAST_NAME}"
  }
}
JSON
  )

  ADMIN_UPDATE_STATUS=$(curl -sS -o /dev/null -w "%{http_code}" \
    -X PATCH "${SUPABASE_URL%/}/auth/v1/admin/users/${ADMIN_USER_ID}" \
    -H "Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}" \
    -H "apikey: ${SUPABASE_SERVICE_ROLE_KEY}" \
    -H "Content-Type: application/json" \
    -d "${ADMIN_UPDATE_PAYLOAD}")

  if [[ "$ADMIN_UPDATE_STATUS" != "200" ]]; then
    echo "✗ Failed to update existing admin user (HTTP ${ADMIN_UPDATE_STATUS})" >&2
    exit 1
  fi
else
  echo "✗ Failed to create admin user (HTTP ${ADMIN_STATUS})" >&2
  cat "${ADMIN_RESPONSE_FILE}" >&2
  exit 1
fi

docker exec -i supabase_db_reward_autopic psql -U postgres -d postgres <<SQL
update auth.users
set email_confirmed_at = now()
where email = '${ADMIN_EMAIL}';

update auth.users
set raw_app_meta_data = jsonb_set(coalesce(raw_app_meta_data, '{}'::jsonb), '{role}', '"employee"', true),
    raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('first_name', '${ADMIN_FIRST_NAME}', 'last_name', '${ADMIN_LAST_NAME}')
where email = '${ADMIN_EMAIL}';
SQL

echo "\nAll done!"
echo "- Customer credentials: ${CUSTOMER_EMAIL} / ${CUSTOMER_PASSWORD}"
echo "- Admin credentials:    ${ADMIN_EMAIL} / ${ADMIN_PASSWORD}"

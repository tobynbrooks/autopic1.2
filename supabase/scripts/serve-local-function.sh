#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
supabase_root=$(cd "${script_dir}/.." && pwd)

# Load SUPABASE_* secrets from .env.supabase.local via shell exports
if [[ -f "${supabase_root}/.env.supabase.local" ]]; then
  set -a
  source "${supabase_root}/.env.supabase.local"
  set +a
fi

# Load non-SUPABASE env vars (Expo, push tokens, Sentry, etc.)
if [[ -f "${supabase_root}/.env.local" ]]; then
  set -a
  source "${supabase_root}/.env.local"
  set +a
fi

# Ensure required env vars exist before serving
: "${SUPABASE_URL:?SUPABASE_URL is required}"
: "${SUPABASE_SERVICE_ROLE_KEY:?SUPABASE_SERVICE_ROLE_KEY is required}"
: "${EXPO_PUSH_ENDPOINT:?EXPO_PUSH_ENDPOINT is required}"
: "${EXPO_ACCESS_TOKEN:?EXPO_ACCESS_TOKEN is required}"
: "${PUSH_EDGE_AUTH_TOKEN:?PUSH_EDGE_AUTH_TOKEN is required}"

cd "${supabase_root}"
supabase functions serve notify-tyre-update --env-file .env.local
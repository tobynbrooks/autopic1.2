#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SUPABASE_DIR="$ROOT_DIR/supabase"
ADMIN_DIR="$ROOT_DIR/admin-panel"
MOBILE_DIR="$ROOT_DIR/mobile-app"

LOG_DIR="$ROOT_DIR/.local-dev-logs"
SUPABASE_LOG="$LOG_DIR/supabase.log"
ADMIN_LOG="$LOG_DIR/admin-panel.log"
MOBILE_LOG="$LOG_DIR/mobile-app.log"

SUPABASE_PID=""
ADMIN_PID=""
MOBILE_PID=""
TAIL_PID=""
SUPABASE_STARTED=0

log() {
  printf '\033[1;32m[start-local]\033[0m %s\n' "$*"
}

err() {
  printf '\033[1;31m[start-local]\033[0m %s\n' "$*" >&2
}

require_cmd() {
  local name="$1"
  if ! command -v "$name" >/dev/null 2>&1; then
    err "Required command '$name' not found on PATH."
    exit 1
  fi
}

ensure_docker_running() {
  if ! docker info >/dev/null 2>&1; then
    err "Docker does not appear to be running. Please start Docker Desktop or the Docker daemon and retry."
    exit 1
  fi
}

load_env_file() {
  local env_file="$1"
  if [[ -f "$env_file" ]]; then
    # shellcheck disable=SC1090
    set -a
    source "$env_file"
    set +a
  fi
}

cleanup() {
  local exit_code=$?
  trap - EXIT INT TERM

  log "Stopping local development services..."

  if [[ -n "${TAIL_PID}" ]] && kill -0 "$TAIL_PID" 2>/dev/null; then
    kill "$TAIL_PID" 2>/dev/null || true
  fi

  if [[ -n "${ADMIN_PID}" ]] && kill -0 "$ADMIN_PID" 2>/dev/null; then
    log "Stopping admin panel (PID $ADMIN_PID)..."
    kill "$ADMIN_PID" 2>/dev/null || true
  fi

  if [[ -n "${MOBILE_PID}" ]] && kill -0 "$MOBILE_PID" 2>/dev/null; then
    log "Stopping mobile app (PID $MOBILE_PID)..."
    kill "$MOBILE_PID" 2>/dev/null || true
  fi

  if [[ $SUPABASE_STARTED -eq 1 ]]; then
    log "Stopping Supabase containers..."
    if ! (cd "$SUPABASE_DIR" && supabase stop >/dev/null 2>&1); then
      err "Failed to stop Supabase cleanly. You may need to run 'cd supabase && supabase stop' manually."
    fi
  fi

  log "Cleanup complete."
  exit $exit_code
}

wait_for_supabase() {
  log "Waiting for Supabase to become ready..."
  local attempts=0
  local max_attempts=30
  local status

  until [[ $attempts -ge $max_attempts ]]; do
    status=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:54321/rest/v1/ || echo "000")
    if [[ "$status" != "000" ]]; then
      log "Supabase is responding (HTTP $status)."
      return
    fi
    ((attempts++))
    sleep 2
  done

  err "Supabase did not become ready in time. Check $SUPABASE_LOG for details."
  exit 1
}

port_in_use() {
  local port="$1"
  if lsof -ti tcp:"$port" >/dev/null 2>&1; then
    return 0
  fi
  return 1
}

start_supabase() {
  if (cd "$SUPABASE_DIR" && supabase status >/dev/null 2>&1); then
    log "Supabase services already running. Skipping restart."
    return
  fi

  SUPABASE_STARTED=1
  log "Starting Supabase stack... (logs: $SUPABASE_LOG)"
  (
    cd "$SUPABASE_DIR"
    supabase start
  ) >>"$SUPABASE_LOG" 2>&1 &
  SUPABASE_PID=$!
}

start_admin_panel() {
  if port_in_use 3001; then
    log "Admin panel already appears to be running on port 3001. Skipping start."
    log "Use './stop-local.sh' if you need to stop existing processes."
    return
  fi
  log "Starting admin panel... (logs: $ADMIN_LOG)"
  (
    cd "$ADMIN_DIR"
    load_env_file ".env.local"
    npm run dev
  ) >>"$ADMIN_LOG" 2>&1 &
  ADMIN_PID=$!
}

start_mobile_app() {
  local expo_ports=(19000 19001 19002 8081)
  local port
  for port in "${expo_ports[@]}"; do
    if port_in_use "$port"; then
      log "Expo already appears to be running on port $port. Skipping start."
      log "Use './stop-local.sh' if you need to stop existing Expo processes."
      return
    fi
  done
  log "Starting mobile app via Expo... (logs: $MOBILE_LOG)"
  (
    cd "$MOBILE_DIR"
    load_env_file ".env.local"
    npx expo start --clear --ios --non-interactive
  ) >>"$MOBILE_LOG" 2>&1 &
  MOBILE_PID=$!
}

stream_logs() {
  log "Streaming logs. Press Ctrl+C to stop all services."
  tail -n +1 -q -F "$SUPABASE_LOG" "$ADMIN_LOG" "$MOBILE_LOG" &
  TAIL_PID=$!
}

main() {
  trap cleanup EXIT INT TERM

  require_cmd supabase
  require_cmd docker
  require_cmd npm
  require_cmd npx
  require_cmd curl

  ensure_docker_running

  mkdir -p "$LOG_DIR"
  : >"$SUPABASE_LOG"
  : >"$ADMIN_LOG"
  : >"$MOBILE_LOG"

  start_supabase
  if [[ -n "$SUPABASE_PID" ]]; then
    wait_for_supabase
  fi

  start_admin_panel
  start_mobile_app
  stream_logs

  log "Local stack is running:"
  log "  - Supabase: http://127.0.0.1:54321"
  log "  - Admin Panel: http://localhost:3001"
  log "  - Expo Dev Server UI: http://localhost:19000"
  log "Logs directory: $LOG_DIR"

  # Keep script running until interrupted; tail exits when cleanup runs.
  wait "$TAIL_PID" || true
}

main "$@"

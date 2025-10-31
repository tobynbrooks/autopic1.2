#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SUPABASE_DIR="$ROOT_DIR/supabase"

log() {
  printf '\033[1;34m[stop-local]\033[0m %s\n' "$*"
}

err() {
  printf '\033[1;31m[stop-local]\033[0m %s\n' "$*" >&2
}

require_cmd() {
  local name="$1"
  if ! command -v "$name" >/dev/null 12>&1; then
    err "Required command '$name' not found on PATH."
    exit 1
  fi
}

stop_processes_by_name() {
  local pattern="$1"
  local label="$2"

  local pids
  pids=$(pgrep -f "$pattern" || true)
  if [[ -z "$pids" ]]; then
    return 1
  fi

  log "Sending SIGTERM to $label (PID(s): $pids)..."
  pkill -15 -f "$pattern" >/dev/null 2>&1 || true
  sleep 2

  local remaining
  remaining=$(pgrep -f "$pattern" || true)
  if [[ -n "$remaining" ]]; then
    log "$label still running, forcing SIGKILL."
    pkill -9 -f "$pattern" >/dev/null 2>&1 || true
  else
    log "$label stopped."
  fi

  return 0
}

kill_processes_on_port() {
  local port="$1"
  local service_name="$2"

  local pids
  if ! pids=$(lsof -ti tcp:"$port" 2>/dev/null || true); then
    pids=""
  fi

  if [[ -z "$pids" ]]; then
    return
  fi

  log "Killing $service_name on port $port (PID(s): $pids)..."
  kill $pids >/dev/null 2>&1 || true
  sleep 1
  for pid in $pids; do
    if kill -0 "$pid" 2>/dev/null; then
      kill -9 "$pid" >/dev/null 2>&1 || true
    fi
  done
}

main() {
  require_cmd supabase
  require_cmd lsof

  log "Stopping local development stack..."

  if ! stop_processes_by_name "npm run dev" "Admin panel"; then
    kill_processes_on_port 3001 "Admin panel"
  fi

  if ! stop_processes_by_name "npx expo start" "Expo Dev Server"; then
    kill_processes_on_port 19000 "Expo Dev Server (main)"
    kill_processes_on_port 19001 "Expo dev tools"
    kill_processes_on_port 19002 "Expo tunnel"
    kill_processes_on_port 8081 "React Native packager"
  fi

  if (cd "$SUPABASE_DIR" && supabase status >/dev/null 2>&1); then
    log "Stopping Supabase containers..."
    if ! (cd "$SUPABASE_DIR" && supabase stop >/dev/null 2>&1); then
      err "Failed to stop Supabase cleanly. Run 'cd supabase && supabase stop' manually if needed."
    else
      log "Supabase stopped."
    fi
  else
    log "Supabase already stopped."
  fi

  log "Stop sequence complete."
}

main "$@"

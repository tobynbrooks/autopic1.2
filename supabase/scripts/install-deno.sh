#!/usr/bin/env bash
set -euo pipefail

# Installs a project-scoped Deno binary under supabase/.deno/
# Usage: scripts/install-deno.sh [version]
#        DENO_VERSION=2.1.4 scripts/install-deno.sh

REQUESTED_VERSION="${1:-${DENO_VERSION:-2.1.4}}"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
INSTALL_DIR="$ROOT_DIR/.deno"
BIN_DIR="$INSTALL_DIR/bin"

OS_NAME="$(uname -s)"
ARCH_NAME="$(uname -m)"

case "$OS_NAME" in
  Darwin)
    PLATFORM="apple-darwin"
    ;;
  Linux)
    PLATFORM="unknown-linux-gnu"
    ;;
  *)
    echo "Unsupported operating system: $OS_NAME" >&2
    exit 1
    ;;
esac

case "$ARCH_NAME" in
  x86_64|amd64)
    ARCH_TAG="x86_64"
    ;;
  arm64|aarch64)
    ARCH_TAG="aarch64"
    ;;
  *)
    echo "Unsupported CPU architecture: $ARCH_NAME" >&2
    exit 1
    ;;
esac

ARCHIVE_NAME="deno-${ARCH_TAG}-${PLATFORM}.zip"
DOWNLOAD_URL="https://github.com/denoland/deno/releases/download/v${REQUESTED_VERSION}/${ARCHIVE_NAME}"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

echo "Downloading Deno v${REQUESTED_VERSION} (${ARCHIVE_NAME})..."
curl -fsSL "$DOWNLOAD_URL" -o "$TMP_DIR/deno.zip"

unzip -q -o "$TMP_DIR/deno.zip" -d "$TMP_DIR"
mkdir -p "$BIN_DIR"

mv "$TMP_DIR/deno" "$BIN_DIR/deno"
chmod +x "$BIN_DIR/deno"

cat <<EOF
Deno v${REQUESTED_VERSION} installed at: $BIN_DIR/deno

Add this directory to your PATH before running Supabase functions:

  export PATH="$BIN_DIR:\$PATH"

Regenerate the function lockfile using the same binary:

  ( export PATH="$BIN_DIR:\$PATH" && \
    cd "$ROOT_DIR/functions/signup-customer" && \
    rm -f deno.lock && \
    deno cache --lock=deno.lock --lock-write index.ts )

EOF

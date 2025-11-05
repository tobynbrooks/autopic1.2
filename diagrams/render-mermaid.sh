#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUTPUT_DIR="$ROOT_DIR/diagrams"
FORMAT="png"
CLEAN_OUTPUT=0
MERM_AID_VERSION="${MERMAID_CLI_VERSION:-@mermaid-js/mermaid-cli@11.12.0}"

usage() {
  cat <<'EOF'
Usage: ./render-mermaid.sh [options] <file1.mmd> [file2.mmd ...]

  -o <output_dir>   Directory to write rendered diagrams (default: ./diagrams)
  -f <format>       Output format extension recognised by mermaid-cli (default: png)
  -c                Clean output directory before rendering
  -h                Show this help message

Each argument must point to a Mermaid `.mmd` file inside the repository.
The script renders every provided file using @mermaid-js/mermaid-cli via npx.
EOF
}

while getopts ":o:f:ch" opt; do
  case "$opt" in
    o)
      OUTPUT_DIR="$ROOT_DIR/${OPTARG#/}"
      ;;
    f)
      FORMAT="$OPTARG"
      ;;
    c)
      CLEAN_OUTPUT=1
      ;;
    h)
      usage
      exit 0
      ;;
    *)
      usage
      exit 1
      ;;
  esac
done
shift $((OPTIND - 1))

if [[ $# -eq 0 ]]; then
  echo "Error: at least one Mermaid .mmd file must be specified." >&2
  usage
  exit 1
fi

if ! command -v npx >/dev/null 2>&1; then
  echo "npx is required but was not found on PATH." >&2
  exit 1
fi

NPX_COMMAND=(npx)
if npx --help 2>&1 | grep -q -- "--yes"; then
  NPX_COMMAND+=(--yes)
fi
NPX_COMMAND+=("$MERM_AID_VERSION")

MMD_FILES=()

resolve_path() {
  local input_path="$1"
  local resolved=""

  if [[ "$input_path" == /* ]]; then
    resolved="$input_path"
  elif [[ -f "$input_path" ]]; then
    resolved="$(cd "$(dirname "$input_path")" && pwd)/$(basename "$input_path")"
  elif [[ -f "$ROOT_DIR/$input_path" ]]; then
    resolved="$ROOT_DIR/$input_path"
  fi

  printf '%s' "$resolved"
}

while [[ $# -gt 0 ]]; do
  arg="$1"
  shift

  resolved_file="$(resolve_path "$arg")"
  if [[ -z "$resolved_file" || ! -f "$resolved_file" ]]; then
    echo "Error: file '$arg' not found." >&2
    exit 1
  fi

  if [[ "${resolved_file##*.}" != "mmd" ]]; then
    echo "Error: file '$arg' is not a .mmd file." >&2
    exit 1
  fi

  if [[ "$resolved_file" != "$ROOT_DIR/"* ]]; then
    echo "Error: file '$arg' must reside inside the repository at $ROOT_DIR." >&2
    exit 1
  fi

  MMD_FILES+=("$resolved_file")
done

if [[ ${#MMD_FILES[@]} -eq 0 ]]; then
  echo "No valid .mmd files to render." >&2
  exit 1
fi

if [[ $CLEAN_OUTPUT -eq 1 && -d "$OUTPUT_DIR" ]]; then
  rm -rf "$OUTPUT_DIR"
fi

mkdir -p "$OUTPUT_DIR"

echo "Rendering ${#MMD_FILES[@]} Mermaid diagrams to $OUTPUT_DIR as .$FORMAT files..."

for file in "${MMD_FILES[@]}"; do
  relative_path="${file#$ROOT_DIR/}"
  output_path="$OUTPUT_DIR/${relative_path%.mmd}.$FORMAT"
  mkdir -p "$(dirname "$output_path")"
  echo "  - $relative_path -> ${output_path#$ROOT_DIR/}"
  "${NPX_COMMAND[@]}" \
    --input "$file" \
    --output "$output_path" \
    --outputFormat "$FORMAT"
done

echo "Done."

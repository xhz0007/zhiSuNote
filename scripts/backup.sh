#!/usr/bin/env bash
# Cross-platform backup wrapper for Linux / macOS / Git Bash on Windows.
# All logic lives in scripts/backup.js so behavior is identical on every OS.
# Usage: ./scripts/backup.sh [output-dir]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ "$#" -gt 0 ] && [ "${1#-}" = "$1" ]; then
    set -- --out "$@"
fi

exec node "${SCRIPT_DIR}/backup.js" "$@"

#!/usr/bin/env bash
# Cross-platform restore wrapper for Linux / macOS / Git Bash on Windows.
# All logic lives in scripts/restore.js so behavior is identical on every OS.
# Usage: ./scripts/restore.sh <backup.tar.gz> [--skip-health]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec node "${SCRIPT_DIR}/restore.js" "$@"

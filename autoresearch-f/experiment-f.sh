#!/bin/bash
# experiment-f.sh — Run one user message format experiment cycle
#
# Usage: ./autoresearch-f/experiment-f.sh
# Stdout: average judge score (e.g. "88.50"), one line
# Stderr: per-profile breakdown
#
# Called by the Claude Code agent after modifying format-spec.json.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_ROOT"

npx tsx autoresearch-f/runner-f.ts

#!/bin/bash
# experiment-t.sh — Run one temperature sweep
#
# Usage: ./autoresearch-t/experiment-t.sh
# Stdout: best_temp=0.65 score=88.25 (one line)
# Stderr: per-temperature, per-profile breakdown
#
# Called by the Claude Code agent after modifying temp-spec.json.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_ROOT"

npx tsx autoresearch-t/runner-t.ts

#!/bin/bash
# experiment-p.sh — Run one persona routing experiment cycle
#
# Usage: ./autoresearch-p/experiment-p.sh
# Stdout: average judge score (e.g. "88.50"), one line
# Stderr: per-profile breakdown with persona used
#
# Called by the Claude Code agent after modifying persona-routing-spec.json.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_ROOT"

npx tsx autoresearch-p/runner-p.ts

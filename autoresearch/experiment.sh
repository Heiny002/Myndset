#!/bin/bash
# experiment.sh — Run one autoresearch experiment cycle
#
# Usage: ./autoresearch/experiment.sh
# Stdout: average judge score (e.g. "73.25"), one line
# Stderr: per-profile breakdown details
#
# Called by the Claude Code agent after modifying system-prompt.md.
# The agent reads the score, git commits if it improved, discards if not.

set -euo pipefail

# Navigate to Myndset project root (where node_modules and .env.local live)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_ROOT"

# Run the experiment runner, capture stdout (score) and pass stderr through
npx tsx autoresearch/runner.ts

/**
 * claude-cli.ts — Shared helper for calling Claude via the CLI.
 *
 * Uses subscription credits instead of API credits.
 * All autoresearch runners import from here instead of using the Anthropic SDK.
 */

import { spawnSync } from 'child_process';

const MODEL = 'claude-sonnet-4-5-20250929';

/**
 * Call Claude synchronously via the CLI.
 * System prompt and user message are passed as args/stdin to avoid shell escaping.
 * Returns the text response (stdout trimmed).
 */
export function callClaude(systemPrompt: string, userMessage: string): string {
  const result = spawnSync(
    'claude',
    [
      '--print',
      '--no-session-persistence',
      '--system-prompt', systemPrompt,
      '--model', MODEL,
      '--tools', '',
    ],
    {
      input: userMessage,
      encoding: 'utf-8',
      maxBuffer: 10 * 1024 * 1024,
      timeout: 300_000, // 5 min per call
    }
  );

  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`claude CLI exited ${result.status}: ${result.stderr?.slice(0, 500)}`);
  }

  return result.stdout.trim();
}

/**
 * callClaude with up to 3 retries on transient errors (non-zero exit).
 * Async so it integrates cleanly with existing async runner loops.
 */
export async function callClaudeWithRetry(
  systemPrompt: string,
  userMessage: string,
  label: string = ''
): Promise<string> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return callClaude(systemPrompt, userMessage);
    } catch (err: any) {
      if (attempt < 3) {
        console.error(`  [${label}] CLI error, retrying (attempt ${attempt + 1}/3):`, err.message?.slice(0, 200));
        await new Promise(r => setTimeout(r, 3000 * attempt));
      } else {
        throw err;
      }
    }
  }
  throw new Error('unreachable');
}

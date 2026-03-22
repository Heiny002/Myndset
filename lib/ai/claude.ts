import Anthropic from '@anthropic-ai/sdk';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { spawn } from 'child_process';

// WORKAROUND: Next.js Turbopack doesn't load .env.local for API routes
// Manually read and parse the env file
if (!process.env.ANTHROPIC_API_KEY) {
  try {
    const envPath = resolve(process.cwd(), '.env.local');
    const envFile = readFileSync(envPath, 'utf8');
    const lines = envFile.split('\n');
    for (const line of lines) {
      const match = line.match(/^ANTHROPIC_API_KEY=(.+)$/);
      if (match) {
        process.env.ANTHROPIC_API_KEY = match[1].trim();
        break;
      }
    }
  } catch (error) {
    console.error('[claude] Failed to load .env.local:', error);
  }
}

// Claude model configurations
export const CLAUDE_MODELS = {
  // Opus 4.6: Most capable — used for orchestration (plan generation)
  OPUS: 'claude-opus-4-6',
  // Sonnet 4.5: High capability + speed — used for script writing
  SONNET_4_5: 'claude-sonnet-4-5-20250929',
  // Sonnet 4: Previous generation (kept for reference)
  SONNET_4: 'claude-sonnet-4-20250514',
  // Haiku: Fast and cost-effective for simple tasks
  HAIKU: 'claude-3-5-haiku-20241022',
} as const;

export type ClaudeModel = (typeof CLAUDE_MODELS)[keyof typeof CLAUDE_MODELS];

// Default model for script generation (Sonnet 4.5)
export const DEFAULT_MODEL: ClaudeModel = CLAUDE_MODELS.SONNET_4_5;

// Orchestration model for plan generation (Opus 4.6)
export const ORCHESTRATOR_MODEL: ClaudeModel = CLAUDE_MODELS.OPUS;

// Cost per million tokens (approximate, check Anthropic pricing for updates)
export const TOKEN_COSTS: Record<string, { input: number; output: number }> = {
  [CLAUDE_MODELS.OPUS]: {
    input: 15.0, // $15 per million input tokens
    output: 75.0, // $75 per million output tokens
  },
  [CLAUDE_MODELS.SONNET_4_5]: {
    input: 3.0, // $3 per million input tokens
    output: 15.0, // $15 per million output tokens
  },
  [CLAUDE_MODELS.SONNET_4]: {
    input: 3.0, // $3 per million input tokens
    output: 15.0, // $15 per million output tokens
  },
  [CLAUDE_MODELS.HAIKU]: {
    input: 0.25, // $0.25 per million input tokens
    output: 1.25, // $1.25 per million output tokens
  },
};

// Create Anthropic client (singleton pattern)
let anthropicClient: Anthropic | null = null;

export function getAnthropicClient(): Anthropic {
  if (!anthropicClient) {
    const apiKey = process.env.ANTHROPIC_API_KEY;

    console.log('[claude] API Key check:', {
      exists: !!apiKey,
      length: apiKey?.length || 0,
      prefix: apiKey?.substring(0, 10) || 'none'
    });

    if (!apiKey) {
      console.error('[claude] All env vars:', Object.keys(process.env).filter(k => k.includes('ANTHROPIC')));
      throw new Error(
        'ANTHROPIC_API_KEY environment variable is not set. Please add it to your .env.local file.'
      );
    }

    anthropicClient = new Anthropic({
      apiKey,
    });
  }

  return anthropicClient;
}

// Types for Claude API interactions
export interface ClaudeMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ClaudeRequestOptions {
  model?: ClaudeModel;
  maxTokens?: number;
  temperature?: number;
  systemPrompt?: string;
}

export interface ClaudeResponse {
  content: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  stopReason: string | null;
  costCents: number;
}

// Calculate cost in cents from token usage
export function calculateCostCents(
  model: ClaudeModel,
  inputTokens: number,
  outputTokens: number
): number {
  const costs = TOKEN_COSTS[model];
  const inputCost = (inputTokens / 1_000_000) * costs.input;
  const outputCost = (outputTokens / 1_000_000) * costs.output;
  // Convert to cents and round to 2 decimal places
  return Math.round((inputCost + outputCost) * 100 * 100) / 100;
}

// ─── CLI adapter (USE_CLAUDE_CLI=true) ───────────────────────────────────────
// Routes through the local `claude -p` CLI instead of the Anthropic API.
// Uses subscription credits — no API key required. Local dev only.

const USE_CLAUDE_CLI = process.env.USE_CLAUDE_CLI === 'true';

function mapModelToCLIAlias(model: ClaudeModel): string {
  if (model.includes('opus')) return 'opus';
  if (model.includes('haiku')) return 'haiku';
  return 'sonnet';
}

function flattenMessagesForCLI(messages: ClaudeMessage[]): string {
  if (messages.length === 1) return messages[0].content;
  // Multi-turn: embed conversation history in the prompt
  const lines: string[] = [];
  for (const msg of messages.slice(0, -1)) {
    lines.push(`${msg.role === 'user' ? 'Human' : 'Assistant'}: ${msg.content}`);
  }
  lines.push(`Human: ${messages[messages.length - 1].content}`);
  return lines.join('\n\n');
}

function buildCLIArgs(model: ClaudeModel, systemPrompt?: string): string[] {
  const args = [
    '--print',
    '--model', mapModelToCLIAlias(model),
    '--output-format', 'text',
    '--no-session-persistence',
    '--tools', '',
    '--permission-mode', 'bypassPermissions',
  ];
  if (systemPrompt) {
    args.push('--system-prompt', systemPrompt);
  }
  return args;
}

async function sendMessageViaCLI(
  messages: ClaudeMessage[],
  options: ClaudeRequestOptions = {}
): Promise<ClaudeResponse> {
  const { model = DEFAULT_MODEL, systemPrompt } = options;
  const prompt = flattenMessagesForCLI(messages);
  const args = buildCLIArgs(model, systemPrompt);

  return new Promise((resolve, reject) => {
    const proc = spawn('claude', args, {
      env: { ...process.env, VAULT_HOOK_RUNNING: '1' },
    });

    proc.stdin.write(prompt);
    proc.stdin.end();

    let output = '';
    let errorOutput = '';
    proc.stdout.on('data', (chunk: Buffer) => { output += chunk.toString(); });
    proc.stderr.on('data', (chunk: Buffer) => { errorOutput += chunk.toString(); });

    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`claude CLI error (code ${code}): ${errorOutput.trim()}`));
      } else {
        resolve({
          content: output.trim(),
          model: mapModelToCLIAlias(model),
          inputTokens: 0,
          outputTokens: 0,
          stopReason: 'end_turn',
          costCents: 0,
        });
      }
    });

    proc.on('error', (err) => {
      reject(new Error(`Failed to spawn claude CLI: ${err.message}`));
    });
  });
}

function streamMessageViaCLI(
  messages: ClaudeMessage[],
  options: ClaudeRequestOptions = {}
): ReadableStream<Uint8Array> {
  const { model = ORCHESTRATOR_MODEL, systemPrompt } = options;
  const prompt = flattenMessagesForCLI(messages);
  const args = buildCLIArgs(model, systemPrompt);
  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    start(controller) {
      const proc = spawn('claude', args, {
        env: { ...process.env, VAULT_HOOK_RUNNING: '1' },
      });

      proc.stdin.write(prompt);
      proc.stdin.end();

      proc.stdout.on('data', (chunk: Buffer) => {
        const text = chunk.toString();
        const data = JSON.stringify({ type: 'text', delta: text });
        controller.enqueue(encoder.encode(`data: ${data}\n\n`));
      });

      proc.on('close', (code) => {
        if (code !== 0) {
          const errData = JSON.stringify({ type: 'error', message: `CLI exited with code ${code}` });
          controller.enqueue(encoder.encode(`data: ${errData}\n\n`));
        } else {
          const doneData = JSON.stringify({ type: 'done', inputTokens: 0, outputTokens: 0, costCents: 0 });
          controller.enqueue(encoder.encode(`data: ${doneData}\n\n`));
        }
        controller.close();
      });

      proc.on('error', (err) => {
        const errData = JSON.stringify({ type: 'error', message: `Failed to spawn claude CLI: ${err.message}` });
        controller.enqueue(encoder.encode(`data: ${errData}\n\n`));
        controller.close();
      });
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────

// Main function to send a message to Claude
export async function sendMessage(
  messages: ClaudeMessage[],
  options: ClaudeRequestOptions = {}
): Promise<ClaudeResponse> {
  if (USE_CLAUDE_CLI) return sendMessageViaCLI(messages, options);

  const client = getAnthropicClient();

  const {
    model = DEFAULT_MODEL,
    maxTokens = 4096,
    temperature = 0.7,
    systemPrompt,
  } = options;

  try {
    const response = await client.messages.create({
      model,
      max_tokens: maxTokens,
      temperature,
      system: systemPrompt,
      messages: messages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
    });

    // Extract text content from response
    const textContent = response.content.find((block) => block.type === 'text');
    const content = textContent?.type === 'text' ? textContent.text : '';

    const inputTokens = response.usage.input_tokens;
    const outputTokens = response.usage.output_tokens;
    const costCents = calculateCostCents(model, inputTokens, outputTokens);

    return {
      content,
      model: response.model,
      inputTokens,
      outputTokens,
      stopReason: response.stop_reason,
      costCents,
    };
  } catch (error) {
    // Re-throw with more context
    if (error instanceof Anthropic.APIError) {
      throw new ClaudeAPIError(
        `Claude API error: ${error.message}`,
        error.status,
        error.error as Record<string, unknown>
      );
    }
    throw error;
  }
}

// Simple helper for single-turn conversations
export async function generateText(
  prompt: string,
  options: ClaudeRequestOptions = {}
): Promise<ClaudeResponse> {
  return sendMessage([{ role: 'user', content: prompt }], options);
}

// Custom error class for Claude API errors
export class ClaudeAPIError extends Error {
  constructor(
    message: string,
    public status: number,
    public details: Record<string, unknown>
  ) {
    super(message);
    this.name = 'ClaudeAPIError';
  }

  isRateLimited(): boolean {
    return this.status === 429;
  }

  isInvalidRequest(): boolean {
    return this.status === 400;
  }

  isAuthenticationError(): boolean {
    return this.status === 401;
  }

  isServerError(): boolean {
    return this.status >= 500;
  }
}

// Rate limiting helper - tracks request timing
const requestTimestamps: number[] = [];
const MAX_REQUESTS_PER_MINUTE = 50; // Conservative limit

export function checkRateLimit(): { allowed: boolean; waitMs: number } {
  const now = Date.now();
  const oneMinuteAgo = now - 60_000;

  // Clean up old timestamps
  while (requestTimestamps.length > 0 && requestTimestamps[0] < oneMinuteAgo) {
    requestTimestamps.shift();
  }

  if (requestTimestamps.length >= MAX_REQUESTS_PER_MINUTE) {
    const oldestRequest = requestTimestamps[0];
    const waitMs = oldestRequest + 60_000 - now;
    return { allowed: false, waitMs };
  }

  requestTimestamps.push(now);
  return { allowed: true, waitMs: 0 };
}

// Streaming message helper — returns a ReadableStream of SSE events
export function streamMessage(
  messages: ClaudeMessage[],
  options: ClaudeRequestOptions = {}
): ReadableStream<Uint8Array> {
  if (USE_CLAUDE_CLI) return streamMessageViaCLI(messages, options);

  const client = getAnthropicClient();
  const {
    model = ORCHESTRATOR_MODEL,
    maxTokens = 4096,
    temperature = 0.7,
    systemPrompt,
  } = options;

  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const stream = await client.messages.stream({
          model,
          max_tokens: maxTokens,
          temperature,
          system: systemPrompt,
          messages: messages.map((m) => ({ role: m.role, content: m.content })),
        });

        for await (const event of stream) {
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
            const data = JSON.stringify({ type: 'text', delta: event.delta.text });
            controller.enqueue(encoder.encode(`data: ${data}\n\n`));
          }
        }

        const finalMessage = await stream.finalMessage();
        const inputTokens = finalMessage.usage.input_tokens;
        const outputTokens = finalMessage.usage.output_tokens;
        const costCents = calculateCostCents(model, inputTokens, outputTokens);

        const doneData = JSON.stringify({ type: 'done', inputTokens, outputTokens, costCents });
        controller.enqueue(encoder.encode(`data: ${doneData}\n\n`));
        controller.close();
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Stream error';
        const errData = JSON.stringify({ type: 'error', message: msg });
        controller.enqueue(encoder.encode(`data: ${errData}\n\n`));
        controller.close();
      }
    },
  });
}

// Retry helper with exponential backoff
export async function withRetry<T>(
  fn: () => Promise<T>,
  options: {
    maxRetries?: number;
    initialDelayMs?: number;
    maxDelayMs?: number;
  } = {}
): Promise<T> {
  const { maxRetries = 3, initialDelayMs = 1000, maxDelayMs = 30000 } = options;

  let lastError: Error | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;

      // Don't retry authentication or invalid request errors
      if (error instanceof ClaudeAPIError) {
        if (error.isAuthenticationError() || error.isInvalidRequest()) {
          throw error;
        }
      }

      // Calculate delay with exponential backoff
      if (attempt < maxRetries) {
        const delay = Math.min(initialDelayMs * Math.pow(2, attempt), maxDelayMs);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  throw lastError;
}

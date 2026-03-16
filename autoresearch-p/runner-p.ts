/**
 * Autoresearch-P Runner — Myndset Voice Persona Router
 *
 * Runs one experiment cycle for persona routing optimization:
 * 1. Load persona-routing-spec.json (the file the agent modifies)
 * 2. Load system-prompt.md (fixed)
 * 3. For each test profile, look up which persona to use for that arena
 * 4. Inject persona writing style into the system prompt
 * 5. Generate script via Claude CLI, judge it
 * 6. Compute avg_judge_score
 * 7. Append to results-p.tsv
 * 8. Print avg_score to stdout
 *
 * Usage: npx tsx autoresearch-p/runner-p.ts
 */

import * as fs from 'fs';
import * as path from 'path';
import { callClaudeWithRetry } from '../autoresearch/claude-cli';
import { judgeScript, type JudgeResult } from '../autoresearch/judge';

const RUNNER_DIR = path.join(__dirname);
const RESULTS_TSV = path.join(RUNNER_DIR, 'results-p.tsv');
const AUTORESEARCH_DIR = path.join(__dirname, '..', 'autoresearch');

const SESSION_MINUTES = 4;
const TARGET_WORDS = Math.round(SESSION_MINUTES * 130);
const MIN_WORDS = Math.round(TARGET_WORDS * 0.95);
const MAX_WORDS = Math.round(TARGET_WORDS * 1.05);

const VOICE_PERSONAS: Record<string, { name: string; writingStyle: string }> = {
  default: {
    name: 'Coach',
    writingStyle: 'Confident and direct. Like a personal coach who knows you deeply. Balanced intensity — firm but warm. Uses short punchy sentences mixed with longer flowing ones.',
  },
  sarge: {
    name: 'Sarge',
    writingStyle: 'Maximum intensity. Drill-sergeant energy meets locker-room speech. Short, punching sentences. Commands. No softness. Raw, aggressive, unfiltered conviction. This voice YELLS with words even when speaking normally.',
  },
  professional: {
    name: 'Adam',
    writingStyle: 'Polished authority. Think executive coach or sports psychologist. Measured, precise language. Strategic framing. Less raw emotion, more calculated conviction.',
  },
  calm: {
    name: 'Sarah',
    writingStyle: 'Warm intensity. Fierce belief wrapped in gentle delivery. Longer sentences, softer transitions. The power is in the quiet certainty, not volume. Pauses carry more weight.',
  },
  energizing: {
    name: 'Antoni',
    writingStyle: 'High-energy enthusiasm. Infectious momentum. Builds excitement through rhythm and repetition. Upbeat, forward-moving, like a hype-man who actually knows your story.',
  },
};

interface PersonaRoutingSpec {
  version: string;
  routing: Record<string, string>;
}

type Profile = Record<string, string>;

function buildPersonaSystemPrompt(baseSystemPrompt: string, personaKey: string): string {
  const persona = VOICE_PERSONAS[personaKey] || VOICE_PERSONAS['default'];
  return `${baseSystemPrompt}

---

# Voice Persona: ${persona.name}

**Writing Style**: ${persona.writingStyle}

Apply this writing style throughout the entire script. The style should be consistent from Beat 1 through Beat 5.`;
}

function buildUserMessage(profile: Profile): string {
  const physicalCueLabels: Record<string, string> = {
    breath: 'deep, powerful breathing', movement: 'physical movement/shaking out',
    posture: 'power posture/standing tall', hands: 'clapping/fist clench', voice: 'vocalization/self-talk aloud',
  };
  const physicalCue = physicalCueLabels[profile.physicalCue] || profile.physicalCue;

  return `Write a complete SELF-RALLY speech based on this user. This person listens ALONE.

# Script Parameters

**Total Duration**: ${SESSION_MINUTES} minutes (STRICT)
**Target Word Count**: ${TARGET_WORDS} words (STRICT RANGE: ${MIN_WORDS}-${MAX_WORDS} words)
**Energy Level**: HIGH — activation, not relaxation
**Style**: Mirror speech / Self-rally / The voice that refuses to let you lose

CRITICAL: Script MUST be ${MIN_WORDS}-${MAX_WORDS} words for the ${SESSION_MINUTES}-minute duration.

# User Context (from questionnaire)

**Performance Arena**: ${profile.userType}
**Immediate Situation**: ${profile.immediateSituation}
**Time Urgency**: ${profile.timeUrgency}
**What's at Stake**: ${profile.stakes}
**Mental State**: ${profile.mentalState}
**What They Need**: ${profile.currentNeed}
**Challenge Type**: ${profile.challengeType}

# Deep Personalization (use these — the user provided them)

**Inner Critic Voice** [USE IN BEAT 1-2: name this voice in The Spiral, confront it in The Confrontation]: "${profile.innerCritic}"
**Peak Performance Memory** [USE IN BEAT 4: weave this memory into The Fuel as vivid sensory flashback]: ${profile.pastSuccess}
**Victory Vision** [USE IN BEAT 4: paint this scene in The Fuel, present tense, multi-sensory]: ${profile.victoryVision}
**Identity Statement** [USE IN BEAT 3: weave into The Reframe as core identity]: "I am someone who ${profile.identityStatement}"
**Physical Activation Cue** [USE IN BEAT 5: end The Lock-In with this action]: ${physicalCue}

# Your Mission

Write a ${SESSION_MINUTES}-minute self-rally speech (~${TARGET_WORDS} words) following the 5-beat Self-Rally Arc:

- The Spiral (${Math.round(TARGET_WORDS * 0.12)} words): Enter their darkness, name what they feel
- The Confrontation (${Math.round(TARGET_WORDS * 0.12)} words): Break the spiral, call out the lie
- The Reframe (${Math.round(TARGET_WORDS * 0.23)} words): Rebuild identity, stack evidence, weave their words
- The Fuel (${Math.round(TARGET_WORDS * 0.23)} words): Vivid sensory peak, goosebump moment, victory made real
- The Lock-In (${Math.round(TARGET_WORDS * 0.12)} words): Physical action, decision crystallized, GO

REMEMBER:
- NEVER use "we/us/together" — this person is ALONE
- Use their questionnaire data — it's deeply personal, honor it
- Follow the pronoun arc: first-person adjacent → second-person → imperative
- Use The Callback: reference Beat 1's fear in Beat 4-5, transformed

Write the complete self-rally speech now.`;
}

interface ExperimentResult {
  profileName: string;
  arena: string;
  personaUsed: string;
  score: number;
  breakdown: JudgeResult;
  wordCount: number;
}

async function runExperiment(): Promise<void> {
  const baseSystemPrompt = fs.readFileSync(path.join(AUTORESEARCH_DIR, 'system-prompt.md'), 'utf-8');

  const specPath = path.join(RUNNER_DIR, 'persona-routing-spec.json');
  const spec: PersonaRoutingSpec = JSON.parse(fs.readFileSync(specPath, 'utf-8'));
  console.error(`[runner-p] Spec v${spec.version} — routing: ${JSON.stringify(spec.routing)}`);

  const profilesDir = path.join(AUTORESEARCH_DIR, 'profiles');
  const profiles: Profile[] = fs
    .readdirSync(profilesDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(profilesDir, f), 'utf-8')));

  const results: ExperimentResult[] = [];

  for (const profile of profiles) {
    const arena = profile.userType || profile.performanceArena || 'default';
    const personaKey = spec.routing[arena] || spec.routing['default'] || 'default';
    const resolvedPersona = VOICE_PERSONAS[personaKey] ? personaKey : 'default';

    const systemPrompt = buildPersonaSystemPrompt(baseSystemPrompt, resolvedPersona);
    const userMessage = buildUserMessage(profile);
    const script = await callClaudeWithRetry(systemPrompt, userMessage, profile.name);
    const wordCount = script.split(/\s+/).filter(Boolean).length;
    const breakdown = await judgeScript(script, profile);

    results.push({ profileName: profile.name, arena, personaUsed: resolvedPersona, score: breakdown.total, breakdown, wordCount });

    console.error(
      `  [${profile.name}] arena=${arena} persona=${resolvedPersona} score=${breakdown.total} (arc=${breakdown.arc} personal=${breakdown.personalization} pronouns=${breakdown.pronouns} rhetoric=${breakdown.rhetoric} perf=${breakdown.performance}) words=${wordCount} — ${breakdown.notes}`
    );
  }

  const avgScore = results.reduce((sum, r) => sum + r.score, 0) / results.length;

  const timestamp = new Date().toISOString();
  const routingStr = Object.entries(spec.routing).map(([a, p]) => `${a}:${p}`).join(',');
  const profileScores = results.map((r) => `${r.profileName.split(' ')[0]}:${r.score}`).join(',');

  if (!fs.existsSync(RESULTS_TSV)) {
    fs.writeFileSync(RESULTS_TSV, 'timestamp\tavg_score\trouting\tprofile_scores\n');
  }
  fs.appendFileSync(RESULTS_TSV, `${timestamp}\t${avgScore.toFixed(2)}\t${routingStr}\t${profileScores}\n`);

  console.error(`[runner-p] avg_score=${avgScore.toFixed(2)}`);
  console.log(avgScore.toFixed(2));
}

runExperiment().catch((err) => {
  console.error('[runner-p] Fatal error:', err);
  process.exit(1);
});

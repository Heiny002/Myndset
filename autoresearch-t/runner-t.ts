/**
 * Autoresearch-T Runner — Myndset Temperature Sweep
 *
 * NOTE: The CLI does not expose a temperature parameter. This runner instead
 * runs the same prompt multiple times to measure score variance and average
 * performance. Each "candidate" in temp-spec.json is now a run index — set
 * candidates to [1,2,3,4,5] to get 5 repeated runs and measure the mean/variance.
 *
 * The "temperature" column in results-t.tsv records the run index.
 *
 * Usage: npx tsx autoresearch-t/runner-t.ts
 * Output: prints "best_run=N score=XX.XX" to stdout, one line
 */

import * as fs from 'fs';
import * as path from 'path';
import { callClaudeWithRetry } from '../autoresearch/claude-cli';
import { judgeScript, type JudgeResult } from '../autoresearch/judge';

const RUNNER_DIR = path.join(__dirname);
const RESULTS_TSV = path.join(RUNNER_DIR, 'results-t.tsv');
const AUTORESEARCH_DIR = path.join(__dirname, '..', 'autoresearch');

const SESSION_MINUTES = 4;
const TARGET_WORDS = Math.round(SESSION_MINUTES * 130);
const MIN_WORDS = Math.round(TARGET_WORDS * 0.95);
const MAX_WORDS = Math.round(TARGET_WORDS * 1.05);

interface TempSpec {
  candidates: number[];
}

type Profile = Record<string, string>;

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

interface ProfileResult {
  profileName: string;
  score: number;
  breakdown: JudgeResult;
  wordCount: number;
}

async function scoreOneRun(
  runIndex: number,
  systemPrompt: string,
  profiles: Profile[]
): Promise<{ avgScore: number; profileResults: ProfileResult[] }> {
  const results: ProfileResult[] = [];

  for (const profile of profiles) {
    const userMessage = buildUserMessage(profile);
    const script = await callClaudeWithRetry(systemPrompt, userMessage, `run${runIndex}/${profile.name}`);
    const wordCount = script.split(/\s+/).filter(Boolean).length;
    const breakdown = await judgeScript(script, profile);

    results.push({ profileName: profile.name, score: breakdown.total, breakdown, wordCount });

    console.error(
      `  [run=${runIndex}][${profile.name}] score=${breakdown.total} (arc=${breakdown.arc} personal=${breakdown.personalization} pronouns=${breakdown.pronouns} rhetoric=${breakdown.rhetoric} perf=${breakdown.performance}) words=${wordCount}`
    );
  }

  const avgScore = results.reduce((sum, r) => sum + r.score, 0) / results.length;
  return { avgScore, profileResults: results };
}

async function runSweep(): Promise<void> {
  const systemPrompt = fs.readFileSync(path.join(AUTORESEARCH_DIR, 'system-prompt.md'), 'utf-8');

  const specPath = path.join(RUNNER_DIR, 'temp-spec.json');
  const spec: TempSpec = JSON.parse(fs.readFileSync(specPath, 'utf-8'));
  console.error(`[runner-t] Running ${spec.candidates.length} run(s) (CLI — no temperature control)`);

  const profilesDir = path.join(AUTORESEARCH_DIR, 'profiles');
  const profiles: Profile[] = fs
    .readdirSync(profilesDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(profilesDir, f), 'utf-8')));

  if (!fs.existsSync(RESULTS_TSV)) {
    fs.writeFileSync(RESULTS_TSV, 'timestamp\trun_index\tavg_score\tprofile_scores\n');
  }

  let bestRun = spec.candidates[0];
  let bestScore = -Infinity;

  for (const runIndex of spec.candidates) {
    console.error(`\n[runner-t] --- Run ${runIndex} ---`);
    const { avgScore, profileResults } = await scoreOneRun(runIndex, systemPrompt, profiles);

    const timestamp = new Date().toISOString();
    const profileScores = profileResults.map((r) => `${r.profileName.split(' ')[0]}:${r.score}`).join(',');
    fs.appendFileSync(RESULTS_TSV, `${timestamp}\t${runIndex}\t${avgScore.toFixed(2)}\t${profileScores}\n`);

    console.error(`[runner-t] run=${runIndex} avg_score=${avgScore.toFixed(2)}`);

    if (avgScore > bestScore) {
      bestScore = avgScore;
      bestRun = runIndex;
    }
  }

  console.error(`\n[runner-t] Best: run=${bestRun} score=${bestScore.toFixed(2)}`);
  console.log(`best_run=${bestRun} score=${bestScore.toFixed(2)}`);
}

runSweep().catch((err) => {
  console.error('[runner-t] Fatal error:', err);
  process.exit(1);
});

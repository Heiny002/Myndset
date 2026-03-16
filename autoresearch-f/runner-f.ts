/**
 * Autoresearch-F Runner — Myndset User Message Format Optimizer
 *
 * Runs one experiment cycle for user message format optimization:
 * 1. Load format-spec.json (the file the agent modifies)
 * 2. Load system-prompt.md (fixed)
 * 3. For each test profile, build user message via the spec-driven formatter
 * 4. Generate script via Claude CLI, judge it
 * 5. Compute avg_judge_score
 * 6. Append to results-f.tsv
 * 7. Print avg_score to stdout
 *
 * Usage: npx tsx autoresearch-f/runner-f.ts
 */

import * as fs from 'fs';
import * as path from 'path';
import { callClaudeWithRetry } from '../autoresearch/claude-cli';
import { judgeScript, type JudgeResult } from '../autoresearch/judge';

const RUNNER_DIR = path.join(__dirname);
const RESULTS_TSV = path.join(RUNNER_DIR, 'results-f.tsv');
const AUTORESEARCH_DIR = path.join(__dirname, '..', 'autoresearch');

const SESSION_MINUTES = 4;
const TARGET_WORDS = Math.round(SESSION_MINUTES * 130);
const MIN_WORDS = Math.round(TARGET_WORDS * 0.95);
const MAX_WORDS = Math.round(TARGET_WORDS * 1.05);

type LabelStyle = 'bold_colon' | 'plain' | 'uppercase' | 'narrative';

interface FormatSpec {
  version: string;
  field_order: string[];
  label_style: LabelStyle;
  tier1_header: string;
  tier2_header: string;
  beat_hints: boolean;
  intro_line: string;
}

interface FieldDef {
  label: string;
  tier: 1 | 2;
  beatHint?: string;
  transform?: (value: string, profile: Record<string, string>) => string;
}

const FIELD_DEFS: Record<string, FieldDef> = {
  performance_arena: { label: 'Performance Arena', tier: 1 },
  immediate_situation: { label: 'Immediate Situation', tier: 1 },
  time_urgency: { label: 'Time Urgency', tier: 1 },
  stakes: { label: "What's at Stake", tier: 1 },
  mental_state: { label: 'Mental State', tier: 1 },
  current_need: { label: 'What They Need', tier: 1 },
  challenge_type: { label: 'Challenge Type', tier: 1 },
  inner_critic: {
    label: 'Inner Critic Voice', tier: 2,
    beatHint: 'USE IN BEAT 1-2: name this voice in The Spiral, confront it in The Confrontation',
    transform: (v) => `"${v}"`,
  },
  past_success: {
    label: 'Peak Performance Memory', tier: 2,
    beatHint: 'USE IN BEAT 4: weave this memory into The Fuel as vivid sensory flashback',
  },
  victory_vision: {
    label: 'Victory Vision', tier: 2,
    beatHint: 'USE IN BEAT 4: paint this scene in The Fuel, present tense, multi-sensory',
  },
  identity_statement: {
    label: 'Identity Statement', tier: 2,
    beatHint: 'USE IN BEAT 3: weave into The Reframe as core identity',
    transform: (v) => `"I am someone who ${v}"`,
  },
  physical_cue: {
    label: 'Physical Activation Cue', tier: 2,
    beatHint: 'USE IN BEAT 5: end The Lock-In with this action',
    transform: (v) => {
      const cueLabels: Record<string, string> = {
        breath: 'deep, powerful breathing', movement: 'physical movement/shaking out',
        posture: 'power posture/standing tall', hands: 'clapping/fist clench', voice: 'vocalization/self-talk aloud',
      };
      return cueLabels[v] || v;
    },
  },
  motivation_source: { label: 'Motivation Source', tier: 2, beatHint: 'USE IN BEAT 3-4' },
  accountability: { label: 'Promise to Self', tier: 2, beatHint: 'USE IN BEAT 5' },
  visualization_style: {
    label: 'Visualization Style', tier: 2,
    beatHint: 'GUIDES BEAT 4 sensory approach',
    transform: (v) => {
      const labels: Record<string, string> = {
        visual: 'vivid visual imagery (they SEE their success)',
        feeling: 'body sensations and feelings (they FEEL it in their body)',
        words: 'internal dialogue and sounds (they HEAR the words)',
        mixed: 'multi-sensory (visual + feeling + audio)',
      };
      return labels[v] || v;
    },
  },
};

const FIELD_TO_PROFILE_KEY: Record<string, string> = {
  performance_arena: 'userType',
  immediate_situation: 'immediateSituation',
  time_urgency: 'timeUrgency',
  stakes: 'stakes',
  mental_state: 'mentalState',
  current_need: 'currentNeed',
  challenge_type: 'challengeType',
  inner_critic: 'innerCritic',
  past_success: 'pastSuccess',
  victory_vision: 'victoryVision',
  identity_statement: 'identityStatement',
  physical_cue: 'physicalCue',
  motivation_source: 'motivationSource',
  accountability: 'accountability',
  visualization_style: 'visualizationStyle',
};

function formatLabel(label: string, style: LabelStyle): string {
  switch (style) {
    case 'bold_colon': return `**${label}**`;
    case 'plain': return label;
    case 'uppercase': return label.toUpperCase();
    case 'narrative': return label.toLowerCase();
    default: return `**${label}**`;
  }
}

type Profile = Record<string, string>;

function buildFormattedContext(spec: FormatSpec, profile: Profile): string {
  const tier1Lines: string[] = [];
  const tier2Lines: string[] = [];

  for (const fieldId of spec.field_order) {
    const def = FIELD_DEFS[fieldId];
    if (!def) { console.error(`[runner-f] Unknown field_id "${fieldId}" — skipping`); continue; }

    const profileKey = FIELD_TO_PROFILE_KEY[fieldId] || fieldId;
    let value = profile[profileKey];
    if (!value || value.trim() === '') continue;

    if (def.transform) value = def.transform(value, profile);
    const formattedLabel = formatLabel(def.label, spec.label_style);

    if (def.tier === 1) {
      tier1Lines.push(`${formattedLabel}: ${value}`);
    } else {
      if (spec.beat_hints && def.beatHint) {
        tier2Lines.push(`${formattedLabel} [${def.beatHint}]: ${value}`);
      } else {
        tier2Lines.push(`${formattedLabel}: ${value}`);
      }
    }
  }

  let ctx = '';
  if (tier1Lines.length > 0) ctx += `${spec.tier1_header}\n\n${tier1Lines.join('\n')}`;
  if (tier2Lines.length > 0) {
    if (ctx) ctx += '\n\n';
    ctx += `${spec.tier2_header}\n\n${tier2Lines.join('\n')}`;
  }
  return ctx;
}

function buildUserMessage(spec: FormatSpec, profile: Profile): string {
  const contextSection = buildFormattedContext(spec, profile);

  return `${spec.intro_line}

# Script Parameters

**Total Duration**: ${SESSION_MINUTES} minutes (STRICT)
**Target Word Count**: ${TARGET_WORDS} words (STRICT RANGE: ${MIN_WORDS}-${MAX_WORDS} words)
**Energy Level**: HIGH — activation, not relaxation
**Style**: Mirror speech / Self-rally / The voice that refuses to let you lose

CRITICAL: Script MUST be ${MIN_WORDS}-${MAX_WORDS} words for the ${SESSION_MINUTES}-minute duration.

${contextSection}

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
  score: number;
  breakdown: JudgeResult;
  wordCount: number;
}

async function runExperiment(): Promise<void> {
  const systemPrompt = fs.readFileSync(path.join(AUTORESEARCH_DIR, 'system-prompt.md'), 'utf-8');

  const specPath = path.join(RUNNER_DIR, 'format-spec.json');
  const spec: FormatSpec = JSON.parse(fs.readFileSync(specPath, 'utf-8'));
  console.error(`[runner-f] Spec v${spec.version} — label_style=${spec.label_style} beat_hints=${spec.beat_hints} fields=${spec.field_order.length}`);

  const profilesDir = path.join(AUTORESEARCH_DIR, 'profiles');
  const profiles: Profile[] = fs
    .readdirSync(profilesDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(profilesDir, f), 'utf-8')));

  const results: ExperimentResult[] = [];

  for (const profile of profiles) {
    const userMessage = buildUserMessage(spec, profile);
    const script = await callClaudeWithRetry(systemPrompt, userMessage, profile.name);
    const wordCount = script.split(/\s+/).filter(Boolean).length;
    const breakdown = await judgeScript(script, profile);

    results.push({ profileName: profile.name, score: breakdown.total, breakdown, wordCount });

    console.error(
      `  [${profile.name}] score=${breakdown.total} (arc=${breakdown.arc} personal=${breakdown.personalization} pronouns=${breakdown.pronouns} rhetoric=${breakdown.rhetoric} perf=${breakdown.performance}) words=${wordCount} — ${breakdown.notes}`
    );
  }

  const avgScore = results.reduce((sum, r) => sum + r.score, 0) / results.length;

  const timestamp = new Date().toISOString();
  const profileScores = results.map((r) => `${r.profileName.split(' ')[0]}:${r.score}`).join(',');
  const tsvLine = `${timestamp}\t${avgScore.toFixed(2)}\t${spec.label_style}\t${spec.beat_hints}\t${spec.field_order.length}\t${profileScores}`;

  if (!fs.existsSync(RESULTS_TSV)) {
    fs.writeFileSync(RESULTS_TSV, 'timestamp\tavg_score\tlabel_style\tbeat_hints\tfield_count\tprofile_scores\n');
  }
  fs.appendFileSync(RESULTS_TSV, tsvLine + '\n');

  console.error(`[runner-f] avg_score=${avgScore.toFixed(2)}`);
  console.log(avgScore.toFixed(2));
}

runExperiment().catch((err) => {
  console.error('[runner-f] Fatal error:', err);
  process.exit(1);
});

/**
 * Autoresearch-Q Runner — Myndset Questionnaire Field Optimizer
 *
 * Runs one experiment cycle for questionnaire field optimization:
 * 1. Load system-prompt.md (fixed)
 * 2. Load questionnaire-spec.json (the file the agent modifies)
 * 3. For each test profile, build MappedQuestionnaireData from spec fields only
 * 4. Build user message via buildQuestionnaireContext()
 * 5. Generate script, judge it
 * 6. Compute composite = avg_judge_score - max(0, (field_count - 2) * 2.5)
 * 7. Append to results-q.tsv
 * 8. Print composite to stdout
 *
 * Usage: npx tsx autoresearch-q/runner-q.ts
 */

import * as fs from 'fs';
import * as path from 'path';
import { callClaudeWithRetry } from '../autoresearch/claude-cli';
import { judgeScript, type JudgeResult } from '../autoresearch/judge';

const RUNNER_DIR = path.join(__dirname);
const RESULTS_TSV = path.join(RUNNER_DIR, 'results-q.tsv');
const AUTORESEARCH_DIR = path.join(__dirname, '..', 'autoresearch');

// 4-minute session: ~520 words target
const SESSION_MINUTES = 4;
const TARGET_WORDS = Math.round(SESSION_MINUTES * 130);
const MIN_WORDS = Math.round(TARGET_WORDS * 0.95);
const MAX_WORDS = Math.round(TARGET_WORDS * 1.05);

// --- Types ---

interface SpecField {
  id: string;
  label: string;
  required: boolean;
}

interface QuestionnaireSpec {
  version: string;
  fields: SpecField[];
}

interface MappedQuestionnaireData {
  userType: string;
  immediateSituation: string;
  timeUrgency?: string;
  stakes?: string;
  mentalState?: string;
  currentNeed?: string;
  challengeType?: string;
  physicalState?: string;
  energyLevel?: string;
  innerCritic?: string;
  pastSuccess?: string;
  victoryVision?: string;
  identityStatement?: string;
  motivationSource?: string;
  physicalCue?: string;
  visualizationStyle?: string;
  accountability?: string;
  sessionLength?: string;
  [key: string]: string | undefined;
}

type Profile = Record<string, string>;

// --- Field alias mapping: spec field id → profile property name ---

const FIELD_ALIAS: Record<string, string> = {
  performance_arena: 'performanceArena',
  immediate_situation: 'immediateSituation',
  mental_state: 'mentalState',
  stakes: 'stakes',
  challenge_type: 'challengeType',
  current_need: 'currentNeed',
  inner_critic: 'innerCritic',
  past_success: 'pastSuccess',
  identity_statement: 'identityStatement',
  visualization_style: 'visualizationStyle',
  time_urgency: 'timeUrgency',
  motivation_source: 'motivationSource',
  accountability: 'accountability',
  session_length: 'sessionLength',
  victory_vision: 'victoryVision',
  physical_cue: 'physicalCue',
};

function toCamelCase(id: string): string {
  return id.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
}

function buildMappedData(spec: QuestionnaireSpec, profile: Profile): MappedQuestionnaireData {
  const data: MappedQuestionnaireData = {
    userType: profile.performanceArena || profile.userType || '',
    immediateSituation: profile.immediateSituation || '',
  };

  for (const field of spec.fields) {
    if (field.id === 'performance_arena' || field.id === 'immediate_situation') continue;

    const profileKey = FIELD_ALIAS[field.id] || toCamelCase(field.id);
    const value = profile[profileKey];

    if (value === undefined || value === null || value === '') {
      if (field.required) {
        console.error(`[runner-q] WARNING: required field "${field.id}" missing from profile "${profile.name}"`);
      }
      continue;
    }

    const mappedKey = FIELD_ALIAS[field.id] || toCamelCase(field.id);
    (data as Record<string, string>)[mappedKey] = value;
  }

  return data;
}

function buildQuestionnaireContext(q: MappedQuestionnaireData): string {
  let ctx = `# User Context (from questionnaire)\n\n**Performance Arena**: ${q.userType}\n**Immediate Situation**: ${q.immediateSituation}`;

  if (q.timeUrgency) ctx += `\n**Time Urgency**: ${q.timeUrgency}`;
  if (q.stakes) ctx += `\n**What's at Stake**: ${q.stakes}`;
  if (q.mentalState) ctx += `\n**Mental State**: ${q.mentalState}`;
  if (q.currentNeed) ctx += `\n**What They Need**: ${q.currentNeed}`;
  if (q.challengeType) ctx += `\n**Challenge Type**: ${q.challengeType}`;
  if (q.physicalState) ctx += `\n**Physical State**: ${q.physicalState}`;
  if (q.energyLevel) ctx += `\n**Energy Level**: ${q.energyLevel}`;

  const tier2Parts: string[] = [];

  if (q.innerCritic) tier2Parts.push(`**Inner Critic Voice** [USE IN BEAT 1-2: name this voice in The Spiral, confront it in The Confrontation]: "${q.innerCritic}"`);
  if (q.pastSuccess) tier2Parts.push(`**Peak Performance Memory** [USE IN BEAT 4: weave this memory into The Fuel as vivid sensory flashback]: ${q.pastSuccess}`);
  if (q.victoryVision) tier2Parts.push(`**Victory Vision** [USE IN BEAT 4: paint this scene in The Fuel, present tense, multi-sensory]: ${q.victoryVision}`);
  if (q.identityStatement) tier2Parts.push(`**Identity Statement** [USE IN BEAT 3: weave into The Reframe as core identity]: "I am someone who ${q.identityStatement}"`);
  if (q.motivationSource) tier2Parts.push(`**Motivation Source** [USE IN BEAT 3-4]: ${q.motivationSource}`);
  if (q.physicalCue) {
    const cueLabels: Record<string, string> = {
      breath: 'deep, powerful breathing', movement: 'physical movement/shaking out',
      posture: 'power posture/standing tall', hands: 'clapping/fist clench', voice: 'vocalization/self-talk',
    };
    tier2Parts.push(`**Physical Activation Cue** [USE IN BEAT 5: end The Lock-In with this action]: ${cueLabels[q.physicalCue] || q.physicalCue}`);
  }
  if (q.visualizationStyle) {
    const vizLabels: Record<string, string> = {
      visual: 'vivid visual imagery (they SEE their success)', feeling: 'body sensations and feelings (they FEEL it in their body)',
      words: 'internal dialogue and sounds (they HEAR the words)', mixed: 'multi-sensory (visual + feeling + audio)',
    };
    tier2Parts.push(`**Visualization Style** [GUIDES BEAT 4 sensory approach]: ${vizLabels[q.visualizationStyle] || q.visualizationStyle}`);
  }
  if (q.accountability) tier2Parts.push(`**Promise to Self** [USE IN BEAT 5]: ${q.accountability}`);

  if (tier2Parts.length) {
    ctx += `\n\n# Deep Personalization (use these — the user provided them)\n\n${tier2Parts.join('\n')}`;
  }

  return ctx;
}

function buildUserMessage(q: MappedQuestionnaireData): string {
  const contextSection = buildQuestionnaireContext(q);

  return `Write a complete SELF-RALLY speech based on this user. This person listens ALONE.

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

  const specPath = path.join(RUNNER_DIR, 'questionnaire-spec.json');
  const spec: QuestionnaireSpec = JSON.parse(fs.readFileSync(specPath, 'utf-8'));
  const fieldCount = spec.fields.length;
  const fieldIds = spec.fields.map((f) => f.id).join(',');

  console.error(`[runner-q] Spec v${spec.version} — ${fieldCount} fields: ${fieldIds}`);

  const profilesDir = path.join(RUNNER_DIR, 'profiles');
  const profiles: Profile[] = fs
    .readdirSync(profilesDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(profilesDir, f), 'utf-8')));

  const results: ExperimentResult[] = [];

  for (const profile of profiles) {
    const mappedData = buildMappedData(spec, profile);
    const userMessage = buildUserMessage(mappedData);
    const script = await callClaudeWithRetry(systemPrompt, userMessage, profile.name);
    const wordCount = script.split(/\s+/).filter(Boolean).length;
    const breakdown = await judgeScript(script, profile);

    results.push({ profileName: profile.name, score: breakdown.total, breakdown, wordCount });

    console.error(
      `  [${profile.name}] score=${breakdown.total} (arc=${breakdown.arc} personal=${breakdown.personalization} pronouns=${breakdown.pronouns} rhetoric=${breakdown.rhetoric} perf=${breakdown.performance}) words=${wordCount} — ${breakdown.notes}`
    );
  }

  const avgJudgeScore = results.reduce((sum, r) => sum + r.score, 0) / results.length;
  const penalty = Math.max(0, (fieldCount - 2) * 2.5);
  const composite = avgJudgeScore - penalty;

  const timestamp = new Date().toISOString();
  const profileScores = results.map((r) => `${r.profileName.split(' ')[0]}:${r.score}`).join(',');
  const tsvLine = `${timestamp}\t${composite.toFixed(2)}\t${avgJudgeScore.toFixed(2)}\t${fieldCount}\t${penalty.toFixed(1)}\t${fieldIds}\t${profileScores}`;

  if (!fs.existsSync(RESULTS_TSV)) {
    fs.writeFileSync(RESULTS_TSV, 'timestamp\tcomposite\tjudge_score\tquestion_count\tpenalty\tfield_ids\tprofile_scores\n');
  }
  fs.appendFileSync(RESULTS_TSV, tsvLine + '\n');

  console.error(`[runner-q] avg_judge=${avgJudgeScore.toFixed(2)} penalty=${penalty.toFixed(1)} composite=${composite.toFixed(2)}`);
  console.log(composite.toFixed(2));
}

runExperiment().catch((err) => {
  console.error('[runner-q] Fatal error:', err);
  process.exit(1);
});

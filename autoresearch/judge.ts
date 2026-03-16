/**
 * Judge LLM — scores a self-rally script on 5 criteria (0-100 total)
 *
 * Uses Claude CLI (subscription credits, no API billing).
 * Higher score = better script. This is what we maximize.
 */

import { callClaudeWithRetry } from './claude-cli';

export interface JudgeResult {
  arc: number;           // Emotional arc quality (0-20)
  personalization: number; // Use of user's specific details (0-20)
  pronouns: number;      // Pronoun architecture correctness (0-20)
  rhetoric: number;      // Rhetorical device quality (0-20)
  performance: number;   // Performance vs. wellness framing (0-20)
  total: number;         // Sum (0-100)
  notes: string;
}

const JUDGE_SYSTEM_PROMPT = `You are an extremely demanding quality judge for self-rally meditation scripts. Your scoring is calibrated so that:
- 18-20 per criterion = truly exceptional, publishable, would give someone chills
- 14-17 = good, clearly competent, above average
- 10-13 = adequate, the element is present and functional
- 5-9 = weak, present but generic, missed opportunities
- 0-4 = missing, broken, or actively harmful

Most professional scripts score 12-15 per criterion. Only rare, masterclass-level work scores 17+. Be demanding. Find the specific weak spots. Respond with ONLY valid JSON, no other text.`;

export async function judgeScript(
  script: string,
  profile: Record<string, string>
): Promise<JudgeResult> {
  const judgePrompt = `Score this self-rally script for the following user profile. Rate each criterion 0-20 (total 0-100).

## USER PROFILE
- Performance Arena: ${profile.userType}
- Situation: ${profile.immediateSituation}
- Stakes: ${profile.stakes}
- Mental State: ${profile.mentalState}
- Inner Critic Voice (must appear in Beats 1-2): "${profile.innerCritic}"
- Past Success Memory (must appear in Beat 4): ${profile.pastSuccess}
- Victory Vision (must appear in Beat 4): ${profile.victoryVision}
- Identity Statement (must appear in Beat 3): "I am someone who ${profile.identityStatement}"
- Physical Cue (must appear in Beat 5): ${profile.physicalCue}

## SCRIPT TO JUDGE
${script}

## SCORING CRITERIA

**1. EMOTIONAL ARC (0-20)**
Score the QUALITY and POWER of each beat, not just its presence:
- Beat 1 SPIRAL: Does it enter their SPECIFIC darkness, or a generic one? Does it feel like their inner voice or a stranger's?
- Beat 2 CONFRONTATION: Is the turn SHARP and unexpected, or does it drift in gradually?
- Beat 3 REFRAME: Is the identity rebuilt with their ACTUAL words (identity statement, past evidence), or generic encouragement?
- Beat 4 FUEL: Is the sensory peak VIVID enough to produce a physical response, or just described?
- Beat 5 LOCK-IN: Is the physical action SPECIFIC to this person, or a generic "take a deep breath"?
14-20 = beats are distinct and powerful. 10-13 = present but average. Below 10 = beats weak or missing.

**2. PERSONALIZATION (0-20)**
Score how DEEPLY personal the script is — not just whether personal data appears, but whether it's transformed into something that hits:
- Inner critic voice: Is it quoted almost verbatim and then surgically dismantled, or just vaguely mentioned?
- Past success: Is it painted as a VIVID sensory flashback (sights, sounds, body sensations), or just referenced?
- Victory vision: Is it rendered in present tense with multi-sensory detail, or described at arm's length?
- Identity statement: Is it woven into a REFRAME of their current doubt, or dropped in as a statement?
- Physical cue: Is it the CULMINATING action of the Lock-In, or mentioned as an afterthought?
18-20 = could ONLY be this person. 12-17 = clearly personalized. Below 12 = generic with names pasted in.

**3. PRONOUN ARCHITECTURE (0-20)**
Score the precision and consistency of the pronoun progression:
- Beat 1 MUST use first-person adjacent throughout ("I know..." / "That voice..." / "Right now...") — any second-person in Beat 1 is a flaw
- Beat 2 MUST use direct second-person — no first-person crept in
- Beat 5 MUST be pure imperative commands — no "you" statements in Lock-In
- ANY instance of "we," "us," or "together" = automatic -5 points
- Pronoun SLIPPAGE within beats (mixing first-person and second-person in same beat) = -2 per instance
18-20 = flawless, textbook execution. 12-17 = minor slips. Below 12 = architecture breaking down.

**4. RHETORICAL CRAFT (0-20)**
Score the EFFECTIVENESS of rhetorical devices — not just their presence:
- Obsessive repetition: Does the repeated phrase BUILD in intensity, or feel like a stutter?
- Antithesis: Is the contrast PRECISE and cutting ("They see nervous. You ARE dangerous."), or vague?
- The Callback: Is the Beat 1 fear TRANSFORMED in Beat 4-5, or just referenced again?
- Physical punctuation: Do the commands interrupt flow in a useful way, or feel forced?
- Memory fragments: Are they SHORT and VIVID (3-7 words), or rambling?
18-20 = the language would actually give someone chills. 12-17 = competent use. Below 12 = flat or mechanical.

**5. PERFORMANCE FRAMING (0-20)**
Score how DANGEROUS the script sounds — this should feel like a weapon, not a hug:
- Does the script use language of IDENTITY and COMPETITIVE EDGE, not motivation or encouragement?
- Does the listener feel DANGEROUS by the end, not just "ready" or "confident"?
- Any wellness-speak ("center yourself," "peace," "breathe slowly," "mindfulness") = -3 per instance
- Does the script honor the specific performance context (athlete/entrepreneur/sales/executive) in the language choices?
- Is the overall register that of a fighter's corner, not a therapist's couch?
18-20 = sounds like Kobe Bryant's inner voice. 12-17 = performance-focused. Below 12 = too soft or generic.

## RESPONSE FORMAT
Return ONLY this JSON (no other text):
{"arc": <0-20>, "personalization": <0-20>, "pronouns": <0-20>, "rhetoric": <0-20>, "performance": <0-20>, "total": <0-100>, "notes": "<one sentence on biggest weakness>"}`;

  const raw = await callClaudeWithRetry(JUDGE_SYSTEM_PROMPT, judgePrompt, 'judge');

  // Strip markdown code fences if present (e.g. ```json ... ```)
  const text = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();

  try {
    const result = JSON.parse(text) as JudgeResult;
    // Recompute total in case the model made an arithmetic error
    result.total = result.arc + result.personalization + result.pronouns + result.rhetoric + result.performance;
    return result;
  } catch {
    console.error('[judge] Failed to parse judge response:', text.slice(0, 300));
    return { arc: 10, personalization: 10, pronouns: 10, rhetoric: 10, performance: 10, total: 50, notes: 'Parse error' };
  }
}

# Autoresearch — Myndset Self-Rally Script Optimizer

## Mission

Improve the quality of AI-generated self-rally meditation scripts by iterating on the system prompt in `autoresearch/system-prompt.md`.

You are the research agent. You run experiments overnight, accumulating improvements via git commits, exactly like Karpathy's autoresearch but for prompt engineering instead of ML training.

---

## The Loop

1. Read this file to understand your mission
2. Read `autoresearch/system-prompt.md` — this is the ONLY file you modify
3. Run `./autoresearch/experiment.sh` — generates 4 scripts (one per test profile) and scores them
4. Read the score from stdout (0-100, higher = better)
5. If score improved vs. best so far: `git add autoresearch/system-prompt.md && git commit -m "score <NEW> (was <PREV>): <one-line description of change"`
6. If score did not improve: revert `system-prompt.md` to the previous version and try something different
7. Repeat

---

## What You're Optimizing

The **system prompt** is the instruction that tells Claude how to write a self-rally speech. It currently describes the 5-beat Self-Rally Arc, pronoun architecture, rhetorical devices, and ElevenLabs voice direction.

The **judge** scores scripts on 5 criteria (20 points each, 100 total):
- **Arc** — Does the script clearly follow all 5 beats in the right order?
- **Personalization** — Does it use the user's specific inner critic, past success, victory vision, identity statement, and physical cue?
- **Pronouns** — Correct progression (first-person adjacent → second-person → imperative), never "we/us/together"
- **Rhetoric** — Obsessive repetition, antithesis, physical punctuation, The Callback
- **Performance** — Language of competitive edge, not wellness/relaxation

The **4 test profiles** are: athlete (jiu-jitsu competitor), entrepreneur (VC pitch), sales (enterprise close), executive (board meeting). Each has rich personal data that should appear in the generated script.

---

## Constraints (Never Violate)

- Do NOT remove the 5-beat Self-Rally Arc structure — it is the product's core architecture
- Do NOT remove the ElevenLabs voice direction section — it drives audio production
- Do NOT make the prompt generic — Myndset is performance-focused, never wellness/therapy
- Do NOT change the output format requirement (script text only, no labels)
- Keep the prompt under ~2000 words — longer is not better
- The file must remain plain Markdown, no code blocks around the whole thing

---

## Strategy Ideas (Start Here)

These are hypotheses — test them one at a time, in order of likelihood to help:

### High-probability improvements
1. **Stronger personalization enforcement** — The judge consistently flags under-use of user's specific data. Add explicit rules like: "You MUST quote or paraphrase the user's inner critic word in Beat 1. You MUST name their specific past success memory in Beat 4. Failure to use these is a critical error."

2. **Beat word-count ratios as hard constraints** — Currently described as percentages. Try making them non-negotiable: "Beat 1 MUST be 12-15% of total words. Beat 4 MUST be 20-25%. If your Beat 4 is shorter than Beat 3, rewrite."

3. **Sharper pronoun examples** — Add 3-4 concrete examples of the pronoun transition: "BAD: 'Let's go get this.' GOOD: 'Stand up. Go get this.' BAD: 'We can do this.' GOOD: 'You've done this.'"

4. **The Callback as mandatory** — Currently listed as an option. Make it a hard requirement: "You MUST include The Callback — take the exact fear or self-doubt from Beat 1 and transform it into fuel in Beat 4. A script without a Callback is incomplete."

### Medium-probability improvements
5. **Neurochemical beat descriptions** — Add more specific language about what each neurochemical state feels like in the listener's body, so the model can write toward a physical sensation rather than just a concept.

6. **Anti-patterns section** — Add a "NEVER DO THIS" list with specific bad examples: never use "deep breath and center yourself," never say "you've got this" (too generic), never use "journey," "mindfulness," "peace of mind."

7. **Beat transition markers** — The current prompt doesn't specify how to transition between beats. Add transition language: "Beat 1 → 2 transition must be a sharp, unexpected pivot — a single short sentence that reframes everything. Like a door slamming shut on the doubt."

8. **Obsessive repetition as structural requirement** — Currently described as a technique. Elevate it: "Every script MUST contain at least one obsessive repetition sequence (same phrase 3-5x, escalating). This is non-negotiable. It is the emotional spine of Beat 4."

### Experimental
9. **Show, don't tell for each beat** — Replace abstract descriptions with a 3-5 word example line for each beat that models the tone: "Beat 1 sounds like: 'I know what's happening right now. That voice — the one that says you freeze — it's loud today.'"

10. **Visualization style matching** — Each profile has a visualization style (visual/feeling/words/mixed). Add explicit guidance: "If visualization style is 'feeling', Beat 4 must describe body sensations first. If 'words', use what they hear. If 'visual', paint the scene."

---

## Git Workflow

Work on the `autoresearch` branch:
```bash
git checkout -b autoresearch  # first time only
```

Commit format when score improves:
```bash
git add autoresearch/system-prompt.md autoresearch/results.tsv
git commit -m "score 76.5 (was 71.0): add mandatory Callback requirement and anti-patterns"
```

If the score drops, revert:
```bash
git checkout autoresearch/system-prompt.md
```

---

## Baseline

Run `./autoresearch/experiment.sh` first to establish the baseline score before making any changes. Record it here (the agent fills this in):

**Baseline score**: 80.75 (Sarah:88 Marcus:73 James:85 Elena:77)
**Best score so far**: 80.75
**Experiments run**: 1

### Baseline weaknesses identified by judge:
- **Pronoun slippage** (biggest issue): second-person "you" bleeding into Beat 1 which must be first-person adjacent; imperative commands not maintained through all of Beat 5
- **Memory rendering**: past success memory described as fact rather than re-lived as vivid sensory flashback
- **Beat 2 sharpness**: confrontation drifts gradually rather than a sharp unexpected pivot
- Marcus (73) and Elena (77) are the weakest profiles — both fail on pronoun architecture

---

## Reading Results

Check `autoresearch/results.tsv` to see the history of all experiments:
```
timestamp    avg_score    profile_scores
2026-03-12T...    71.25    Sarah:68,Marcus:74,Elena:71,James:72
```

The per-profile breakdown shows which archetypes are improving and which are lagging.

---

## Cost

Each experiment costs approximately:
- Script generation: 4 profiles × ~$0.01 (Sonnet 4.5) = ~$0.04
- Judge scoring: 4 profiles × ~$0.001 (Haiku) = ~$0.004
- **Total per experiment: ~$0.044**
- **Overnight (8 hours, ~200 experiments): ~$9**

---

## Start Command

To kick off a new experiment run:
```
Hi, read autoresearch/program.md and let's start a new autoresearch run. First establish the baseline score, then begin iterating on system-prompt.md to improve it.
```

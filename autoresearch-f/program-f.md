# User Message Format Program

## Mission

Find the optimal format for how questionnaire answers are presented in the user message.

The model's attention to specific fields — especially `inner_critic`, `past_success`, and `victory_vision` — is the top driver of the personalization score. Better formatting = model reliably picks up those fields in the right beats. Currently data is presented with `**Bold Label**:` prefixes and beat hints like `[USE IN BEAT 4]`. But is that the best way to direct attention?

**Hypothesis**: The way we label and order fields influences which ones the model uses most reliably. Reordering to put the highest-value fields last (recency effect), removing noise fields, or changing label style may improve personalization score +2–6 pts.

---

## The Loop

1. Read this file
2. Edit `autoresearch-f/format-spec.json` — change one or more fields
3. Run `./autoresearch-f/experiment-f.sh`
4. Read stdout: average judge score
5. Read stderr for per-profile breakdown
6. If score improved: `git add autoresearch-f/format-spec.json autoresearch-f/results-f.tsv && git commit -m "score <NEW> (was <PREV>): <one-line description>"`
7. If score dropped: `git checkout autoresearch-f/format-spec.json`
8. Repeat

---

## What You're Optimizing

- **Target file**: `autoresearch-f/format-spec.json`
- **Fixed file**: `autoresearch/system-prompt.md` (never modify this in autoresearch-f)
- **Score**: `avg_judge_score` only — no penalty for formatting changes.

---

## Format Spec Fields

```json
{
  "version": "1.0",
  "field_order": ["performance_arena", "immediate_situation", ...],
  "label_style": "bold_colon",
  "tier1_header": "# User Context (from questionnaire)",
  "tier2_header": "# Deep Personalization (use these — the user provided them)",
  "beat_hints": true,
  "intro_line": "Write a complete SELF-RALLY speech based on this user. This person listens ALONE."
}
```

### `field_order`
Controls which fields appear and in what order. The runner builds Tier 1 (context) and Tier 2 (personalization) sections by reading this list in order.

Available fields:
- **Tier 1** (context): `performance_arena`, `immediate_situation`, `time_urgency`, `stakes`, `mental_state`, `current_need`, `challenge_type`
- **Tier 2** (personalization): `inner_critic`, `past_success`, `victory_vision`, `identity_statement`, `physical_cue`, `motivation_source`, `accountability`, `visualization_style`

### `label_style`
Controls how field labels are rendered:
- `bold_colon` (current): `**Inner Critic Voice**: "..."` — clear but verbose
- `plain`: `Inner Critic Voice: "..."` — cleaner
- `uppercase`: `INNER CRITIC VOICE: "..."` — high contrast, may direct more attention
- `narrative`: lower case label, embedded in a flow

### `tier1_header` / `tier2_header`
The section heading lines. Experiment with more urgent phrasing:
- `"# CRITICAL: Use every item in this section verbatim"` → forces attention
- `"# Script Source Material (DO NOT IGNORE)"` → directive framing

### `beat_hints`
Boolean. When `true`: `**Inner Critic Voice** [USE IN BEAT 1-2: name this voice...]: "..."`.
When `false`: `**Inner Critic Voice**: "..."`.

**Hypothesis**: Beat hints increase personalization score because they directly map data to output structure. Removing them saves tokens but may hurt accuracy.

### `intro_line`
The opening line of the user message. Try:
- More emphatic: `"Write a deeply personal SELF-RALLY speech for this individual. Every detail below MUST appear in the script. This person listens ALONE."`
- More directive: `"You are writing for ONE specific person. Use their exact words. This person listens ALONE."`

---

## Strategy

### Phase 1: Baseline
Run with current spec (baseline should match ~86.50).

### Phase 2: High-probability experiments (in order)

**1. Remove beat_hints** — set `"beat_hints": false`. Does removing annotations hurt or help?

**2. Reorder fields: put top-value at end** — the model has recency bias. Move `inner_critic`, `past_success`, `victory_vision`, `identity_statement` to the very bottom:
```json
"field_order": ["performance_arena", "immediate_situation", "time_urgency", "stakes", "mental_state", "current_need", "challenge_type", "physical_cue", "inner_critic", "past_success", "victory_vision", "identity_statement"]
```

**3. More emphatic tier2_header**:
```json
"tier2_header": "# CRITICAL: These details MUST appear verbatim in the script — no paraphrasing"
```

**4. More emphatic intro_line** — stronger direction at top:
```json
"intro_line": "Write a deeply personal SELF-RALLY speech. Every detail below is sacred — use it or the script fails. This person listens ALONE."
```

**5. Try uppercase labels** — set `"label_style": "uppercase"`. Does high-contrast labeling improve field pickup?

**6. Trim Tier 1 to minimum** — remove `time_urgency`, `challenge_type`, `current_need` from field_order (already in immediate_situation implicitly). Does stripping noise improve signal-to-noise for personalization fields?

### Phase 3: Combine best findings
Once you've found which individual changes help, combine them into a single spec.

---

## Baseline

**Baseline (current format-spec.json, original field order)**: 79.75 (Sarah:81, Marcus:79, James:71, Elena:88)
**Best format found**: recency reorder — `identity_statement` last, `physical_cue` before personalization fields
**Best score found**: 86.50 (Sarah:94, Marcus:84, James:86, Elena:82)

### Findings (2026-03-16, 6 experiments via CLI)

**Recency reorder is the only clear win (+6.75 pts).** Moving `identity_statement` to the very end of `field_order` (after `victory_vision`) gives it the strongest position in context. Sarah hit 94/100 with pronouns 20/20. The model attends to the last item in a section most reliably.

**All other changes neutral or harmful:**
- `beat_hints=false`: 80.00 — negligible (+0.25). Beat hints neither help nor hurt.
- Emphatic `tier2_header` ("MUST appear verbatim"): 76.75 — harmful. Over-prescription makes scripts stilted.
- Emphatic `intro_line` with Beat 5 note: 83.00 — mixed. Helped James pronouns (20/20) but hurt Sarah/Marcus.
- `label_style=uppercase`: 82.75 — neutral-to-harmful. No clear benefit.
- Trim Tier 1 to 9 fields: 82.50 — net harmful. Marcus 92 (best ever!) but Elena collapsed to 67. Profiles respond inconsistently to field count.

**The persistent ceiling: Beat 5 Lock-In pronoun slippage.** Every experiment's judge notes included "Beat 5 uses 'you' statements instead of pure imperatives." This is not a format problem — it's a system-prompt instruction gap. The `autoresearch/system-prompt.md` needs an explicit, mandatory Beat 5 rule.

**What NOT to try:**
- Emphatic headers ("MUST", "CRITICAL") in tier2_header — backfires
- Removing beat hints — no benefit
- Aggressive Tier 1 trimming — inconsistent across profiles

---

## Git Workflow

Work on the `autoresearch` branch.

Commit format:
```bash
git add autoresearch-f/format-spec.json autoresearch-f/results-f.tsv
git commit -m "score 89.25 (was 86.50): emphatic tier2_header + field recency reorder"
```

Revert:
```bash
git checkout autoresearch-f/format-spec.json
```

---

## Cost

Each experiment: ~$0.044 (4 profiles × generation + judge)
Overnight (200 experiments): ~$9

---

## Reading Results

Check `autoresearch-f/results-f.tsv`:
```
timestamp    avg_score    label_style    beat_hints    field_count    profile_scores
2026-03-16T...    89.25    bold_colon    true    12    Sarah:91,Marcus:88,James:89,Elena:89
```

---

## Start Command

```
Hi, read autoresearch-f/program-f.md and start the format optimization. First establish the baseline, then test the high-probability experiments in order.
```

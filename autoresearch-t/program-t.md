# Temperature Sweep Program

## Mission

Find the optimal `temperature` parameter for self-rally script generation.

Temperature controls the randomness of generation. At 0.8 (current baseline) the model is quite exploratory. Lower temperatures produce more precise, structured output — better for pronoun architecture. Higher temperatures produce more vivid, unexpected language — potentially better for rhetoric and performance framing.

**Hypothesis**: The current baseline score of ~86.50 has a ceiling partly imposed by temperature. Pronoun slippage (Beat 1 bleeding into second-person) may be temperature-sensitive — lower temps produce tighter rule adherence. The sweet spot is unknown.

---

## The Loop

1. Read this file
2. Edit `autoresearch-t/temp-spec.json` — set the `candidates` list to the temperatures you want to test
3. Run `./autoresearch-t/experiment-t.sh`
4. Read stdout: `best_temp=X score=Y`
5. Read stderr for per-temperature, per-profile breakdown
6. If a new best temperature was found: `git add autoresearch-t/temp-spec.json autoresearch-t/results-t.tsv && git commit -m "score <Y> (was <PREV>) at temp=<X>: <one-line finding>"`
7. Narrow the candidate range and re-run for fine-grained search
8. Repeat until you've found the globally optimal temperature

---

## What You're Optimizing

- **Target file**: `autoresearch-t/temp-spec.json` — `candidates` list of floats
- **Fixed file**: `autoresearch/system-prompt.md` (never modify this in autoresearch-t)
- **Score**: `avg_judge_score` only — no penalty. Temperature has no user-facing cost.

---

## Strategy

### Phase 1: Coarse sweep (all 9 candidates)
Run the full sweep with `[0.5, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 1.0]` to find the rough optimal region.

- Note which temperature beats baseline (0.8 → ~86.50)
- Note which profiles improve most (Marcus and Elena are the weakest at 73/77 — they're the main target)

### Phase 2: Fine-grained search
Once Phase 1 identifies a promising region (e.g., 0.6–0.7), narrow the candidates:
```json
{ "candidates": [0.60, 0.62, 0.64, 0.65, 0.66, 0.68, 0.70] }
```

### Phase 3: Verify best candidate
Run the best temperature 3 times to confirm it's not a variance spike:
```json
{ "candidates": [0.65, 0.65, 0.65] }
```
Average the three scores — that's the verified best.

---

## What To Look For

- **Pronoun precision**: Lower temps → better Beat 1 first-person adherence, better Beat 5 imperative consistency
- **Rhetorical vividness**: Higher temps → more unexpected metaphors, stronger antithesis
- **Per-profile patterns**: Marcus (sales) and Elena (entrepreneur) may respond differently than Sarah/James

---

## Baseline

Run the full sweep first to establish baseline values.

**Baseline (temperature=0.8)**: 83.25 (single coarse run, this system-prompt version)
**Best temperature found**: 0.85
**Best score found**: 82.83 (3-run verified average)

### Findings (2026-03-16)

**Temperature has negligible leverage.** Full coarse sweep (9 candidates) + 3x verification of top 3 showed:
- Verified averages: 0.85→82.83, 0.70→82.42, 1.0→82.33 — all within 0.5 pts of each other
- Within-temperature variance (~3 pts) exceeds between-temperature differences
- No pronoun-precision benefit from lower temps (Elena pronouns: 11–19 randomly at every temp)
- Elena (Sales) is the main variance driver — her score dominates avg swings more than temperature does

**Recommendation**: Use 0.85 as the standard temperature (marginal winner). Do NOT spend more cycles on temperature — it is not a high-leverage knob. Pursue persona routing (autoresearch-p) or format (autoresearch-f) instead.

---

## Git Workflow

Work on the `autoresearch` branch.

Commit format when new best temperature found:
```bash
git add autoresearch-t/temp-spec.json autoresearch-t/results-t.tsv
git commit -m "score 88.25 (was 86.50) at temp=0.65: lower temp tightens pronoun architecture"
```

If a temperature doesn't improve:
- No commit needed — just update `candidates` and re-run

---

## Cost

Each temperature candidate costs:
- Script generation: 4 profiles × ~$0.01 = ~$0.04
- Judging: 4 profiles × ~$0.001 = ~$0.004
- **Per temperature: ~$0.044**
- **Full 9-candidate sweep: ~$0.40**
- **Fine-grained 7-candidate sweep: ~$0.31**
- **Total to find optimum: ~$1–2**

---

## Reading Results

Check `autoresearch-t/results-t.tsv`:
```
timestamp    temperature    avg_score    profile_scores
2026-03-16T...    0.65    88.25    Sarah:90,Marcus:86,James:89,Elena:88
```

---

## Start Command

```
Hi, read autoresearch-t/program-t.md and run the temperature sweep. Start with all 9 candidates, then narrow to find the optimal temperature.
```

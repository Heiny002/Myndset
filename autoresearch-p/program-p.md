# Voice Persona Router Program

## Mission

Find the optimal voice persona for each performance arena.

Currently all users get the same default (Coach) persona. But Sarah the athlete may score higher with Sarge; Elena the entrepreneur may respond better to Professional. Routing by `userType` (performance_arena) could unlock +5–8 pts for specific users — especially Marcus (sales, 73) and Elena (entrepreneur, 77), the weakest profiles.

---

## The Loop

1. Read this file
2. Edit `autoresearch-p/persona-routing-spec.json` — change `routing` values for one or more arenas
3. Run `./autoresearch-p/experiment-p.sh`
4. Read stdout: average judge score
5. Read stderr for per-profile breakdown (including which persona was used)
6. If score improved: `git add autoresearch-p/persona-routing-spec.json autoresearch-p/results-p.tsv && git commit -m "score <NEW> (was <PREV>): <one-line description>"`
7. If score dropped: `git checkout autoresearch-p/persona-routing-spec.json`
8. Repeat

---

## What You're Optimizing

- **Target file**: `autoresearch-p/persona-routing-spec.json` — the `routing` object maps arena → persona key
- **Fixed file**: `autoresearch/system-prompt.md` (never modify this in autoresearch-p)
- **Score**: `avg_judge_score` only — no penalty. Persona is invisible to users.

---

## Available Personas

| Key | Name | Style |
|-----|------|-------|
| `default` | Coach | Confident, direct, balanced intensity. Short punchy + longer flowing sentences. |
| `sarge` | Sarge | Maximum intensity. Drill-sergeant. Commands. No softness. Raw conviction. |
| `professional` | Adam | Polished authority. Executive coach energy. Measured, precise, strategic. |
| `calm` | Sarah | Warm intensity. Quiet certainty. Longer sentences, softer transitions. |
| `energizing` | Antoni | High-energy enthusiasm. Infectious momentum. Rhythm and repetition. |

---

## Available Arenas (Profile userTypes)

- `athlete` — Sarah (jiu-jitsu, state championship qualifier)
- `entrepreneur` — Elena (VC pitch, investor meeting)
- `sales` — Marcus (enterprise close, end of quarter)
- `executive` — James (board meeting, crisis presentation)

---

## Strategy

### Phase 1: Baseline
First run with all arenas set to `default` to establish baseline (~86.50 expected, matching autoresearch baseline).

### Phase 2: Weakest profiles first
Start with Marcus (sales, 73) and Elena (entrepreneur, 77) — they have the most room to improve.

**Hypotheses by arena:**

**Athlete (Sarah)**: Try `sarge` — raw conviction and commands match athletic activation. Sarah currently scores well (~88) so don't break what works. Try after other arenas.

**Sales (Marcus)**: Try `professional` first — sales professionals respond to strategic framing and polished authority. Then try `sarge` — high-pressure close energy.

**Entrepreneur (Elena)**: Try `professional` — VC pitch context is high-stakes but strategic. Or `energizing` — momentum and enthusiasm for a pitch context.

**Executive (James)**: Try `professional` — board room energy matches measured precision. Try `calm` — quiet certainty for a crisis situation.

### Phase 3: Combinations
Once you've tested each arena independently, try the best combination of all four:
```json
{
  "routing": {
    "athlete": "sarge",
    "entrepreneur": "professional",
    "sales": "professional",
    "executive": "professional"
  }
}
```

### Phase 4: Fine-tune
Try swapping individual arenas in the best combination to see if any single change improves further.

---

## Baseline

**Baseline (all default)**: 83.50 (Sarah:75, Marcus:88, James:88, Elena:83)
**Best routing found**: `athlete=sarge, entrepreneur=professional, sales=default, executive=default`
**Best score found**: 86.75 (Sarah:90, Marcus:84, James:88, Elena:85)

### Findings (2026-03-16, 9 experiments)

**athlete=sarge is the single clearest win.** Sarah's pronoun score goes 13→19-20 consistently; Sarge's command-style naturally enforces the Beat 5 imperative requirement. Sarah improved from 75 (baseline, bad run) to 85-90 across all sarge runs.

**entrepreneur=professional adds marginal signal for Marcus.** Got 84 in the best run (vs. 83 with default this same session). Inconsistent across runs — Marcus is inherently volatile. Keeping professional as marginally better.

**sales=sarge is catastrophically wrong.** Elena collapsed from 83→59 with sarge. Never use sarge for sales context — the drill-sergeant style destroys pronoun architecture when the persona's voice conflicts with the script's first-person-adjacent requirement.

**executive=professional hurts James.** James dropped 88→80. Default is correct for executive — the current system prompt's Coach style already aligns with board-room register.

**The ceiling: Beat 4 sensory depth.** The judge flagged the same weakness in every single run across every persona: "past success memory lacks vivid sensory flashback." This is not a persona problem — it's a system-prompt instruction problem. The next highest-ROI optimization is strengthening the Beat 4 sensory flashback requirement in autoresearch/system-prompt.md.

### What NOT to try again
- `sales=sarge` — Elena: 83→59
- `executive=professional` — James: 88→80
- `entrepreneur=calm` — Marcus: 84→81, worse than professional
- `entrepreneur=sarge` — not tested, but expected catastrophic based on sarge pattern

---

## Git Workflow

Work on the `autoresearch` branch.

Commit format when score improves:
```bash
git add autoresearch-p/persona-routing-spec.json autoresearch-p/results-p.tsv
git commit -m "score 89.50 (was 86.50): sales=professional, entrepreneur=professional lift Marcus+Elena"
```

Revert if score drops:
```bash
git checkout autoresearch-p/persona-routing-spec.json
```

---

## Cost

Each experiment costs:
- Script generation: 4 profiles × ~$0.01 = ~$0.04
- Judging: 4 profiles × ~$0.001 = ~$0.004
- **Per experiment: ~$0.044**
- **To explore all 5 personas × 4 arenas: ~$0.88 total**
- **Overnight (200 experiments): ~$9**

---

## Reading Results

Check `autoresearch-p/results-p.tsv`:
```
timestamp    avg_score    routing    profile_scores
2026-03-16T...    89.50    athlete:sarge,entrepreneur:professional,...    Sarah:91,Marcus:88,James:89,Elena:90
```

---

## Start Command

```
Hi, read autoresearch-p/program-p.md and start the persona router optimization. First establish the baseline (all arenas = default), then test Marcus and Elena with different personas.
```

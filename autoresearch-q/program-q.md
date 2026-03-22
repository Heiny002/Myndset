# Questionnaire Optimization Program

## Goal
Find the minimum field set that maximizes composite score.

## Scoring Formula
composite = avg_judge_score - max(0, (question_count - 2) × 2.5)

## Baseline
Run `bash autoresearch-q/experiment-q.sh` to establish starting composite (~60-66 expected).

## What You Can Edit
ONLY edit `fields[]` in `autoresearch-q/questionnaire-spec.json`.
- Add fields from the full candidate list
- Remove non-required fields
- NEVER modify or remove `performance_arena` or `immediate_situation` (required: true)

## Sacred Fields (Never Remove)
`inner_critic`, `past_success`, `victory_vision` — these three drive ~15-20 pts of judge personalization score.

## Strategy (Highest-Probability First)
1. Remove `accountability`, `motivation_source`, `visualization_style` together → saves 7.5 penalty pts, expected <3pt quality loss → net +4.5
2. Remove `time_urgency` (often embedded in immediate_situation)
3. Remove `stakes` + `challenge_type` (often embedded in immediate_situation)
4. Test minimum viable: [performance_arena, immediate_situation, inner_critic, past_success, identity_statement] — 5 fields

## Git Commit Format
`score 71.5/6q (was 64.0/10q): remove accountability, motivation_source, visualization_style`

## Full Candidate Field List
- performance_arena (REQUIRED)
- immediate_situation (REQUIRED)
- inner_critic
- past_success
- identity_statement
- stakes
- challenge_type
- current_need
- mental_state
- accountability
- motivation_source
- visualization_style
- time_urgency
- session_length
- victory_vision

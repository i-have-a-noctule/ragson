# Experiment evaluation overhaul

> "Your champion won 7 of 10 duels. Four of them were a fast wrong answer against a slow wrong answer. Congratulations on the fastest failure."
> - El Barto

## Overview

**Request**: Improve how the experiment results are scored and shown. Use the JEV decision model with more criteria, add deterministic metrics, check that the judge prompt scores correctly, show mean, p50, p90 and p99 latency (total and per stage), give the scoreboard more data, show the answer of every question with a contender selector, and compare per category.

**Created**: 2026-12-07

## What

The change has three parts.

1. **Better scoring.**
    - The JEV judge answers four decision questions in one call: correctness, completeness, faithfulness to the retrieved context, and relevance.
    - Three deterministic metrics come in: ROUGE-L F1, hit rate@k and precision@k.
    - Scorecards add p50, p90 and p99, coverage, pipeline cost, latency per stage and summaries per category.
2. **Trust in the numbers.**
    - A labelled golden set and the `make check-judge` command measure the agreement of the judge with human labels.
    - Each experiment stores the judge model, the judge prompt version and the judge cost.
    - A re-score action applies the new metrics to finished experiments, from the stored answers.
    - The duel rule compares the correctness score first. A judge outage marks a case "not judged" and never changes the rule.
3. **A clearer result screen.** The experiment screen gets five underline tabs:
    - Overview
    - Scoreboard
    - Latency
    - Categories
    - Questions, with a question list and an inspector that shows the answer, the reference, every metric with its reason, and the passages.

## Why

The current screen shows a tournament, but you cannot trust its data or examine it:

- **The judge is one yes/no question.** It does not see the context, so it cannot measure faithfulness. Nobody has tested it against labelled answers.
- **A judge failure changes the rule.** The run falls back to the grounding gates, so one duel can use two different rules.
- **Wrong answers win on latency.** When both answers are wrong, the faster one wins the case.
- **Latency is a mean only.** No percentiles exist, and the stage chart shows means.
- **"Every question" shows only a verdict.** It does not show the answer, the reference, the metrics or the passages.
- **Categories group rows only.** No metric or win rate is shown per category.
- **The judge alias floats.** `jev-latest` can change between experiments, and the experiment does not record which judge scored it.

## Impact

- **SDK `evaluation` family:**
    - New judge contract (`AnswerJudge`).
    - Seven new metric names.
    - New `MetricSummary` and `StrategyScorecard` fields.
    - All the new fields have defaults, so stored experiments still load.
- **Server:**
    - New endpoint `POST /experiments/{id}/rescore`.
    - New `Experiment.judge` and `Experiment.rescored_at` fields.
    - New `ExperimentComparison.judge_changed` field.
    - A new `judge_check` command module.
- **Frontend:**
    - The duel rule in `tournament.ts` changes.
    - The 526-line `ExperimentDetail.tsx` splits into five tab views.
    - New model files with tests.
- **Cost:** every judged answer still takes one JEV call. The call now has four questions and the retrieved context, so its prompt is longer.

## Flow

```mermaid
flowchart LR
  Run[Strategy run] --> Eval[AnswerEvaluator]
  Eval --> Judge["AnswerJudge (JEV, 4 questions, 1 call)"]
  Eval --> Det["Deterministic metrics: ROUGE-L, hit@k, precision@k, recall, MRR, nDCG"]
  Eval --> Gates[Grounding gates]
  Judge --> AE[AnswerEvaluation + judge_usage]
  Det --> AE
  Gates --> AE
  AE --> Agg["build_scorecards: mean, CI, p50/p90/p99, coverage, stages, categories, cost"]
  Agg --> Exp[(Experiment + judge identity)]
  Exp --> UI["Result tabs: Overview, Scoreboard, Latency, Categories, Questions"]
  Stored[(Stored answers)] -.rescore.-> Eval
  Golden[(judge_golden_set.json)] -.make check-judge.-> Judge
```

## Watch out

> [!WARNING]
> Run `pnpm generate:api` after modules 01 to 04. The pre-push hook fails when `schema.gen.ts` does not match the API.

> [!WARNING]
> Never remove or rename a metric literal. Stored experiments validate their dict keys against these literals, so a removed name makes old payloads unreadable.

> [!WARNING]
> Run `make check-judge` only when you accept the cost. It loads the root `.env` and calls the real JEV model.

# Implementation Tasks

## Task Breakdown

### [Judge criteria](04-implementation/01-judge-criteria/spec.md)
- [x] Add the judgment contracts
- [x] Rename the judge base
- [x] Write `DecisionAnswerJudge`
- [x] Wrap invalid decisions
- [x] Call the judge once in `AnswerEvaluator`
- [x] Add the judged metrics
- [x] Wire the server
- [x] **Commit.** `feat(evaluation): judge answers on four criteria in one decision call` ← after steps 1-7

### [Deterministic metrics](04-implementation/02-deterministic-metrics/spec.md)
- [x] Add the metric names
- [x] Add `word_tokens`
- [x] Write `RougeL`
- [x] Write `HitRateAtK` and `PrecisionAtK`
- [x] Register the metrics
- [x] **Commit.** `feat(evaluation): add rouge-l and retrieval cutoff metrics` ← after steps 1-5
- [x] Read `answer_prose` in `TokenRecall`
- [x] **Commit.** `fix(evaluation): measure token recall on the answer prose` ← after step 6

### [Scorecard statistics](04-implementation/03-scorecard-statistics/spec.md)
- [x] Extend the summary schemas
- [x] Compute the percentiles
- [x] Add coverage
- [x] Add the cost
- [x] Add stage latency summaries
- [x] Add category summaries
- [x] **Commit.** `feat(evaluation): add latency percentiles, coverage, cost and breakdowns to scorecards` ← after steps 1-6
- [x] Add `JudgeProvenance`
- [x] Fill the scored answers
- [x] Flag a judge change
- [x] Regenerate the wire types
- [x] **Commit.** `feat(experiments): record the judge identity and cost of an experiment` ← after steps 7-10

### [Re-score](04-implementation/04-rescore/spec.md)
- [x] Add the error
- [x] Write `_rescore_experiment`
- [x] Keep the old data on failure
- [x] Add the route
- [x] Regenerate the wire types
- [x] **Commit.** `feat(experiments): rescore a finished experiment from stored answers` ← after steps 1-5
- [x] Add the mutation
- [x] Add the button
- [x] **Commit.** `feat(experiments): add a re-score action to the result screen` ← after steps 6-7

### [Judge golden check](04-implementation/05-judge-golden-check/spec.md)
- [x] Write the golden set
- [x] Write `judge_check.py`
- [x] Report the agreement
- [x] Fail below the minimum
- [x] Add the Make target
- [x] **Commit.** `feat(evaluation): add a judge golden set and the check-judge command` ← after steps 1-5

### [Duel rules](04-implementation/06-duel-rules/spec.md)
- [x] Add the scoring rule
- [x] Add `qualityOf`
- [x] Rewrite `decideCase`
- [x] Leave not-judged cases out of the win rate
- [x] Show not-judged cases
- [x] **Commit.** `fix(experiments): decide duels on the correctness score with a margin` ← after steps 1-5

### [Result screen](04-implementation/07-result-screen/spec.md)
- [x] Add the search params
- [x] Add `ResultTabs`
- [x] Move the current panels into `OverviewView`
- [x] Show a judge change in the comparison view
- [x] **Commit.** `refactor(experiments): split the result screen into tabs` ← after steps 1-4
- [x] Write `scoreboard-columns.ts`
- [x] Write `ScoreboardView`
- [x] Write `latency-statistics.ts` and `LatencyView`
- [x] **Commit.** `feat(experiments): show the full scoreboard and latency percentiles` ← after steps 5-7
- [x] Write `category-comparison.ts`
- [x] Write `CategoriesView`
- [x] **Commit.** `feat(experiments): compare contenders per category` ← after steps 8-9
- [x] Write `question-inspector.ts`
- [x] Write `QuestionsView`
- [x] Remove the replaced components
- [x] **Commit.** `feat(experiments): inspect each question and answer` ← after steps 10-12

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
- [x] **Commit the gate's changes.** `fix: {subject}` for bug fixes, `refactor: {subject}` for polish.

## Task Order

```mermaid
flowchart LR
  M1[01 Judge criteria] --> M2[02 Deterministic metrics]
  M1 --> M3[03 Scorecard statistics]
  M2 --> M3
  M3 --> M4[04 Re-score]
  M1 --> M5[05 Judge golden check]
  M6[06 Duel rules]
  M3 --> M7[07 Result screen]
  M4 --> M7
  M6 --> M7
```

Module 05 and module 06 are independent of the others after module 01. Module 06 has no backend dependency.

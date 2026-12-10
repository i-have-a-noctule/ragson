# Experiment report API

| | |
|---|---|
| **What changes** | The server computes the progress, the verdict, the tournament, the category win rates and the quality frontier of an experiment. |
| **Who notices** | The web UI and the MCP tools. Users see the same numbers as before. |
| **Files** | 7 new · 2 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** `GET /experiments/{id}` returns 1-5 MB of raw runs. The browser computes the verdict and the win rates in TypeScript.

**Proposed.** `GET /experiments/{id}/report?tie_break=` returns a small report with every computed figure. `GET /experiments/{id}/duel` returns the case outcomes of one pairing.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/application/experiment_reports/__init__.py` | `NEW` | `~+0` | Empty package marker. |
| `apps/server/src/rag_server/application/experiment_reports/schemas.py` | `NEW` | `~+120` | Frozen report DTOs: `ExperimentReport`, `DuelReport`, `TieBreak`, `ScoringRule`, `PriceAxis`. |
| `apps/server/src/rag_server/application/experiment_reports/run_quality.py` | `NEW` | `~+45` | `scoring_rule_of`, `quality_of`, `is_right_answer`, `is_finished`. |
| `apps/server/src/rag_server/application/experiment_reports/verdict.py` | `NEW` | `~+110` | `verdict_of` with the best, fastest, cheapest and balanced contenders. |
| `apps/server/src/rag_server/application/experiment_reports/tournament.py` | `NEW` | `~+140` | `duel`, `standings`, `rivalries`, `closest_rivalry`, `share_decided_by_answer`, `category_win_rates`. |
| `apps/server/src/rag_server/application/experiment_reports/frontier.py` | `NEW` | `~+60` | `quality_frontier` and `frontier_steps` for one price axis. |
| `apps/server/src/rag_server/application/experiment_reports/service.py` | `NEW` | `~+70` | `build_experiment_report` and `build_duel_report`. |
| `apps/server/src/rag_server/api/experiments/router.py` | `EDIT` | `+41 −0` | Two GET routes: `/{experiment_id}/report` and `/{experiment_id}/duel`. |
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | `~+200 −0` | Regenerated with `pnpm generate:api`. |

## Steps

### Unit 1 — `feat(experiments): compute experiment reports on the server`

- [ ] **1. Add the report DTOs.** Write `schemas.py` with the shapes in Contracts. Use `FrozenModel` style (`model_config = ConfigDict(frozen=True)`).
    - *Done when* `uv run pyright` passes on the new folder.
- [ ] **2. Port the run quality rules.** Copy `qualityOf`, `isRightAnswer` and `scoringRuleOf` from `tournament.ts`. Import `CORRECTNESS_THRESHOLD` from `rag_sdk.evaluation.aggregation`.
    - *Done when* a failed run gives quality 0 and an unjudged run gives `None`.
- [ ] **3. Port the verdict.** Copy `outcomeOf`, `extremeOf`, `scaled`, `balancedOf` and `verdictOf` from `verdict.ts`. Keep `BALANCE_WEIGHTS` = 0.5, 0.25, 0.25.
    - *Done when* `verdict_of` returns the same contender ids as the TypeScript code on the fixture of `verdict.test.ts`.
- [ ] **4. Port the tournament.** Copy `decideCase`, `duel`, `standings`, `rivalries`, `closestRivalry` and `shareDecidedByAnswer` from `tournament.ts`, and `categoryWinRates` from `category-comparison.ts`. Keep `QUALITY_MARGIN = 0.1`, `EVEN_LATENCY_MS = 1`, `EVEN_COST_USD = 1e-7`.
    - *Done when* the standings order matches the TypeScript fixture.
- [ ] **5. Port the quality frontier.** Copy `qualityFrontier` and `frontierSteps` from `quality-frontier.ts`. The price of a contender is its mean `latency_ms` or mean `cost_usd` from the verdict row.
    - *Done when* a dominated contender names the contender that beats it.
- [ ] **6. Build the report.** Write `build_experiment_report(experiment, *, tie_break)` and `build_duel_report(experiment, *, first_contender_id, second_contender_id, tie_break)`. Compute the frontier for both price axes. Set `default_price_axis` to `cost` when any contender reports a cost.
    - *Done when* `build_experiment_report` runs on a stored experiment without network calls.

> [!WARNING]
> Keep every function pure. The report reads only the `Experiment` object, so the API layer stays the only place that loads data.

### Unit 2 — `feat(experiments): serve the report and duel endpoints`

- [ ] **7. Add the two routes.** Load the experiment with `load_experiment` in `asyncio.to_thread`, inside `experiment_errors_to_http()`. Return `ExperimentReport` and `DuelReport`.
    - *Done when* `GET /experiments/{id}/report` returns 200 for a finished experiment and 404 for an unknown id.
- [ ] **8. Refuse a wrong pairing.** Return 400 when a contender id is not in the experiment, or when both ids are equal. Raise a new `ExperimentReportError` subclass of the jobs `BAD_REQUEST` errors.
    - *Done when* `GET /experiments/{id}/duel?first_contender_id=a&second_contender_id=a` returns 400.
- [ ] **9. Regenerate the wire types.** Run `pnpm --filter web-frontend-ui generate:api`.
    - *Done when* `make check-api-contract` passes.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/server/src/rag_server/api/experiments/router.py`

```diff
--- a/apps/server/src/rag_server/api/experiments/router.py
+++ b/apps/server/src/rag_server/api/experiments/router.py
@@ -36,3 +36,9 @@ from rag_server.application.jobs.service import (
     submit_experiment_job,
     submit_rescore_job,
 )
+from rag_server.application.experiment_reports.schemas import (
+    DuelReport,
+    ExperimentReport,
+    TieBreak,
+)
+from rag_server.application.experiment_reports.service import build_duel_report, build_experiment_report
@@ -179,3 +185,38 @@ async def rescore_experiment(
             store=store,
         )
     return _submission(rescoring)
+
+
+@router.get("/{experiment_id}/report", response_model=ExperimentReport)
+async def get_experiment_report(
+    experiment_id: str,
+    tie_break: TieBreak = TieBreak.LATENCY,
+    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
+    store: ExperimentStore = Depends(get_experiment_store),
+) -> ExperimentReport:
+    with experiment_errors_to_http():
+        experiment = await asyncio.to_thread(
+            load_experiment, experiments_registry, store, experiment_id
+        )
+        return build_experiment_report(experiment, tie_break=tie_break)
+
+
+@router.get("/{experiment_id}/duel", response_model=DuelReport)
+async def get_experiment_duel(
+    experiment_id: str,
+    first_contender_id: str = Query(min_length=1),
+    second_contender_id: str = Query(min_length=1),
+    tie_break: TieBreak = TieBreak.LATENCY,
+    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
+    store: ExperimentStore = Depends(get_experiment_store),
+) -> DuelReport:
+    with experiment_errors_to_http():
+        experiment = await asyncio.to_thread(
+            load_experiment, experiments_registry, store, experiment_id
+        )
+        return build_duel_report(
+            experiment,
+            first_contender_id=first_contender_id,
+            second_contender_id=second_contender_id,
+            tie_break=tie_break,
+        )
```

> [!DECISION]
> The report is computed on each request, not stored. A running experiment changes on every poll, and the computation reads data already in memory.

### `apps/server/src/rag_server/application/experiment_reports/tournament.py` (new)

```python
QUALITY_MARGIN = 0.1
EVEN_LATENCY_MS = 1.0
EVEN_COST_USD = 1e-7

def decide_case(first: StrategyRun, second: StrategyRun, *, tie_break: TieBreak, rule: ScoringRule) -> CaseDecision:
    first_quality = quality_of(first, rule)
    second_quality = quality_of(second, rule)
    if first_quality is None or second_quality is None:
        return CaseDecision(first_quality, second_quality, winner=CaseWinner.NOT_JUDGED, reason=CaseReason.NOT_JUDGED)
    if abs(first_quality - second_quality) >= QUALITY_MARGIN:
        winner = CaseWinner.FIRST if first_quality > second_quality else CaseWinner.SECOND
        return CaseDecision(first_quality, second_quality, winner=winner, reason=CaseReason.ANSWER)
    ...  # tie value: latency_ms or token_usage.cost_usd, infinity when missing; even under the even gap

def duel(cases: Sequence[EvaluationCaseResult], first_id: str, second_id: str, *, tie_break: TieBreak, rule: ScoringRule) -> Duel: ...
def standings(contenders: Sequence[Contender], cases: Sequence[EvaluationCaseResult], *, tie_break: TieBreak, rule: ScoringRule) -> tuple[Standing, ...]: ...
def category_win_rates(experiment: Experiment, *, tie_break: TieBreak, rule: ScoringRule) -> tuple[CategoryWinRates, ...]: ...
```

### `apps/server/src/rag_server/application/experiment_reports/service.py` (new)

```python
def build_experiment_report(experiment: Experiment, *, tie_break: TieBreak) -> ExperimentReport:
    rule = scoring_rule_of(experiment)
    verdict = verdict_of(experiment, rule=rule)
    pairs = rivalries(experiment.contenders, experiment.cases, tie_break=tie_break, rule=rule)
    return ExperimentReport(
        experiment_id=experiment.experiment_id,
        status=experiment.status,
        scoring_rule=rule,
        tie_break=tie_break,
        progress=progress_of(experiment),
        verdict=verdict,
        standings=standings(experiment.contenders, experiment.cases, tie_break=tie_break, rule=rule),
        rivalries=tuple(rivalry_summary(pair) for pair in pairs),
        closest_rivalry=closest_rivalry(pairs),
        share_decided_by_answer=share_decided_by_answer(pairs),
        category_win_rates=category_win_rates(experiment, tie_break=tie_break, rule=rule),
        frontiers={axis: frontier_of(verdict, axis) for axis in PriceAxis},
        default_price_axis=default_price_axis_of(verdict),
    )
```

## Contracts

The web UI (module 02) and the MCP (module 04) consume these shapes.

```python
class TieBreak(StrEnum):
    LATENCY = "latency"
    COST = "cost"

class ScoringRule(StrEnum):
    JUDGE = "judge"
    GATES = "gates"

class PriceAxis(StrEnum):
    COST = "cost"
    LATENCY = "latency"

class RunProgress(FrozenModel):
    total_runs: int
    finished_runs: int
    failed_runs: int

class ContenderOutcome(FrozenModel):
    contender_id: str
    number: int                      # 1-based row number of the New experiment screen
    quality: float | None
    right_answers: int
    question_count: int
    latency_ms: float | None
    cost_usd: float | None

class Verdict(FrozenModel):
    rows: tuple[ContenderOutcome, ...]   # best quality first; no quality last
    best_contender_id: str | None
    baseline_contender_id: str | None
    fastest_contender_id: str | None
    cheapest_contender_id: str | None
    balanced_contender_id: str | None    # None with fewer than two contenders

class Standing(FrozenModel):
    contender_id: str
    number: int
    beaten: int
    lost: int
    played: int
    average_win_rate: float | None

class RivalrySummary(FrozenModel):
    first_contender_id: str
    second_contender_id: str
    first_wins: int
    second_wins: int
    even: int
    not_judged: int
    shared: int
    win_rate: float | None               # share of shared cases the first takes; even counts half
    decided_by_answer: int               # wins decided by answer quality, not the tie-break

class ContenderPair(FrozenModel):
    first_contender_id: str
    second_contender_id: str

class CategoryWinRates(FrozenModel):
    category: str
    win_rates: dict[str, float | None]   # contender_id -> average win rate in the category

class FrontierPoint(FrozenModel):
    contender_id: str
    price: float
    quality: float

class DominatedPoint(FrozenModel):
    contender_id: str
    by_contender_id: str

class FrontierStep(FrozenModel):
    from_contender_id: str
    to_contender_id: str
    quality_gain_points: float
    extra_price: float
    price_per_point: float

class QualityFrontier(FrozenModel):
    points: tuple[FrontierPoint, ...]
    frontier_contender_ids: tuple[str, ...]   # cheapest first
    dominated: tuple[DominatedPoint, ...]
    steps: tuple[FrontierStep, ...]
    missing_contender_ids: tuple[str, ...]    # no quality or no price yet

class ExperimentReport(FrozenModel):
    experiment_id: str
    status: JobStatus
    scoring_rule: ScoringRule
    tie_break: TieBreak
    progress: RunProgress
    verdict: Verdict
    standings: tuple[Standing, ...]
    rivalries: tuple[RivalrySummary, ...]     # only pairings with shared cases
    closest_rivalry: ContenderPair | None
    share_decided_by_answer: float | None
    category_win_rates: tuple[CategoryWinRates, ...]
    frontiers: dict[PriceAxis, QualityFrontier]
    default_price_axis: PriceAxis

class CaseWinner(StrEnum):
    FIRST = "first"
    SECOND = "second"
    EVEN = "even"
    NOT_JUDGED = "not_judged"

class CaseReason(StrEnum):
    ANSWER = "answer"
    LATENCY = "latency"
    COST = "cost"
    EVEN = "even"
    NOT_JUDGED = "not_judged"

class CaseOutcome(FrozenModel):
    case_id: str
    question: str
    first_quality: float | None
    second_quality: float | None
    winner: CaseWinner
    reason: CaseReason

class DuelReport(FrozenModel):
    first_contender_id: str
    second_contender_id: str
    tie_break: TieBreak
    shared: int
    win_rate: float | None
    cases: tuple[CaseOutcome, ...]
```

HTTP:

| Method | Path | Query | Response |
|---|---|---|---|
| GET | `/experiments/{experiment_id}/report` | `tie_break` = `latency` (default) or `cost` | `ExperimentReport` |
| GET | `/experiments/{experiment_id}/duel` | `first_contender_id`, `second_contender_id`, `tie_break` | `DuelReport` |

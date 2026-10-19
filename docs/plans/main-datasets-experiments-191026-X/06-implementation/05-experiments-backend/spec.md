# Experiments Backend Implementation

## Overview

Reshape experiments to *one KB + one dataset + N strategies*. The flow uses the dataset domain: assignment check, case selection, and source-path filtering. Orchestration moves out of the router. Remove the duplicate `/evaluations` path and the SDK `EvaluationDataset`, which is no longer used.

## Files to Modify/Create

`SRV = apps/server/src/rag_server`, `SDK = packages/rag-sdk/src/rag_sdk`

- `SRV/application/jobs/schemas.py`:
  - Delete `EvaluationRequest`.
  - Make `ExperimentRequest` standalone with `knowledge_base_id: str`.
  - Add `EvaluationCaseResult.category`, `Experiment.knowledge_base_id` and `Experiment.dataset_name`. Remove `Experiment.knowledge_base_ids`.
  - Add `CaseBatch.category`.
  - Keep `EvaluationJob`, because history reads legacy records.
- `SRV/application/jobs/errors.py`: Add `UnreadableExperimentError`.
- `SRV/application/jobs/service.py`:
  - Rewrite `plan_case_batches` and `submit_experiment_job`. Add `load_experiment`.
  - `experiment_summary` sets the new fields.
  - Delete `run_evaluation_job`, `_run_and_record_evaluation_job` and `submit_evaluation_job`.
  - Narrow `_run_scored_job(record: Experiment, …)` and `_fail_if_unfinished(job: BatchJob | Experiment)`.
- `SRV/application/execution/execution_history.py`: Delete `record_evaluation` (it becomes an orphan). Keep `load_execution` reading the `"evaluation"` kind.
- `SRV/api/experiments/dependencies.py`: Add `experiment_errors_to_http`.
- `SRV/api/experiments/router.py`: Rewrite `submit_experiment`, `list_experiments`, `get_experiment` and `compare_experiment`. Delete `_experiment_or_http`.
- `SRV/api/evaluations/` (delete the whole package: `__init__.py`, `dependencies.py`, `router.py`).
- `SRV/main.py`: Remove the `evaluation_router` import and the `include_router` call.
- `SRV/composition.py`: Delete `get_evaluation_registry` and `app.state.evaluations = JobRegistry()`. Remove the imports that become unused (`EvaluationJob`, if no longer referenced).
- `SRV/application/evaluation/service.py` and `SRV/application/evaluation/errors.py` (delete): `select_cases` and `UnknownEvaluationCaseError` have no users left. `application/evaluation/factory.py` stays.
- `SDK/evaluation/schemas.py`: Delete `class EvaluationDataset`. Run `grep -rn "EvaluationDataset\b" packages apps/server/src`, which must return nothing.

## Implementation Guidelines

### `SRV/application/jobs/schemas.py`

```python
EXPERIMENT_NAME_MAXIMUM_LENGTH = 120


class ExperimentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=EXPERIMENT_NAME_MAXIMUM_LENGTH)
    dataset_id: str = Field(min_length=1)
    knowledge_base_id: str = Field(min_length=1)
    strategies: list[StrategyName] = Field(min_length=1)
    index_ids: list[str] = Field(default=[DEFAULT_INDEX_ID], min_length=1)
    providers: ProviderSelections = Field(default_factory=ProviderSelections)
    parameters: StrategyParameterSet = Field(default_factory=StrategyParameterSet)
    baseline_strategy: StrategyName | None = None
    case_ids: list[str] | None = Field(default=None, min_length=1)

    @model_validator(mode="after")
    def baseline_is_compared(self) -> Self:
        is_baseline_outside_comparison = (
            self.baseline_strategy is not None and self.baseline_strategy not in self.strategies
        )
        if is_baseline_outside_comparison:
            raise ValueError("baseline_strategy must be one of strategies")
        return self


class EvaluationCaseResult(BaseModel):
    case: EvaluationCase
    category: str | None = None
    runs: list[StrategyRun]
```

In `Experiment`:
- Replace `knowledge_base_ids: list[str]` with `knowledge_base_id: str`.
- Add `dataset_name: str` right after `dataset_id`.

The other fields stay. In `CaseBatch`, add `category: str | None` between `case` and `batch_job`.

### `SRV/application/jobs/errors.py`

```python
class UnreadableExperimentError(Exception):
    def __init__(self, *, experiment_id: str) -> None:
        self.experiment_id = experiment_id
        super().__init__(
            f"experiment {experiment_id} was saved in a format this version cannot read"
        )
```

### `SRV/application/jobs/service.py`

Import changes:
- Add `from pathlib import Path`, `from pydantic import ValidationError`, `from rag_server.application.datasets.service import evaluation_case, select_experiment_cases`, `UnknownJobError` / `UnreadableExperimentError` from `jobs.errors`, and `Dataset` / `DatasetCase` from `infrastructure.app_database.schemas`.
- Remove `EvaluationDataset`, `EvaluationJob`, `EvaluationRequest` and `record_evaluation`.

```python
def plan_case_batches(
    request: ExperimentRequest, cases: Sequence[DatasetCase]
) -> list[CaseBatch]:
    case_batches: list[CaseBatch] = []
    for dataset_case in cases:
        batch_request = BatchRequest(
            query=dataset_case.question,
            knowledge_base_ids=[request.knowledge_base_id],
            strategies=request.strategies,
            index_ids=request.index_ids,
            providers=request.providers,
            parameters=request.parameters,
        )
        case_batches.append(
            CaseBatch(
                case=evaluation_case(dataset_case),
                category=dataset_case.category,
                batch_job=create_batch_job(batch_request),
                batch_request=batch_request,
            )
        )
    return case_batches


def experiment_summary(experiment: Experiment) -> ExperimentSummary:
    return ExperimentSummary(
        experiment_id=experiment.experiment_id,
        name=experiment.name,
        dataset_id=experiment.dataset_id,
        dataset_name=experiment.dataset_name,
        knowledge_base_id=experiment.knowledge_base_id,
        strategies=tuple(experiment.strategies),
        status=experiment.status.value,
        created_at=experiment.created_at,
        finished_at=experiment.finished_at,
    )


def submit_experiment_job(
    experiments_registry: JobRegistry[Experiment],
    request: ExperimentRequest,
    *,
    dataset: Dataset,
    knowledge_bases_directory: Path,
    execution: BatchExecution,
    store: ExperimentStore,
) -> Experiment:
    cases = select_experiment_cases(
        dataset,
        knowledge_base_id=request.knowledge_base_id,
        case_ids=request.case_ids,
        knowledge_base_root=knowledge_bases_directory / request.knowledge_base_id,
    )
    case_batches = plan_case_batches(request, cases)
    experiment = Experiment(
        experiment_id=uuid4().hex,
        name=request.name,
        dataset_id=dataset.dataset_id,
        dataset_name=dataset.name,
        knowledge_base_id=request.knowledge_base_id,
        strategies=list(request.strategies),
        index_ids=list(request.index_ids),
        parameters=request.parameters,
        provider_selections=request.providers,
        execution_tuning=execution.execution_tuning,
        baseline_strategy=request.baseline_strategy or request.strategies[0],
        correctness_judge_configured=execution.correctness_judge_configured,
        providers_used=list(execution.components.provenance),
        cases=[
            EvaluationCaseResult(
                case=case_batch.case, category=case_batch.category, runs=case_batch.batch_job.runs
            )
            for case_batch in case_batches
        ],
    )
    logger.info(
        "experiment_submitted",
        experiment_id=experiment.experiment_id,
        name=experiment.name,
        dataset_id=experiment.dataset_id,
        knowledge_base_id=experiment.knowledge_base_id,
        case_count=len(case_batches),
    )
    experiments_registry.track(
        experiment, _run_and_record_experiment(experiment, case_batches, execution, store)
    )
    return experiment


def load_experiment(
    experiments_registry: JobRegistry[Experiment], store: ExperimentStore, experiment_id: str
) -> Experiment:
    try:
        return experiments_registry.get(experiment_id)
    except UnknownJobError:
        stored_experiment_record = store.get(experiment_id)
    try:
        return Experiment.model_validate_json(stored_experiment_record.payload_json)
    except ValidationError as error:
        raise UnreadableExperimentError(experiment_id=experiment_id) from error
```

Keep `_run_and_record_experiment`, `stored_experiment` and `build_experiment_comparison` unchanged. Change the signatures of `_run_scored_job(record: Experiment, case_batches, execution)` and `_fail_if_unfinished(job: BatchJob | Experiment)`.

### `SRV/application/execution/execution_history.py`

Delete `record_evaluation` and the imports that only it used. Keep `load_execution` and its `EvaluationJob.model_validate_json` branch.

### `SRV/api/experiments/dependencies.py`

Keep `get_experiment_providers` and `get_experiment_execution`. Add:

```python
from collections.abc import Generator
from contextlib import contextmanager

from fastapi import HTTPException, status

from rag_server.application.datasets.errors import (
    DatasetNotAssignedError,
    EmptyDatasetSelectionError,
    UnknownExperimentCasesError,
)
from rag_server.application.jobs.errors import UnreadableExperimentError
from rag_server.infrastructure.app_database.errors import (
    AppDatabaseOperationError,
    UnknownDatasetError,
    UnknownExperimentError,
)
from rag_server.logging_config import get_logger

BAD_REQUEST_ERRORS = (UnknownExperimentCasesError,)
NOT_FOUND_ERRORS = (UnknownDatasetError, UnknownExperimentError)
CONFLICT_ERRORS = (DatasetNotAssignedError, EmptyDatasetSelectionError)
GONE_ERRORS = (UnreadableExperimentError,)
UNAVAILABLE_ERRORS = (AppDatabaseOperationError,)

logger = get_logger(__name__)


@contextmanager
def experiment_errors_to_http() -> Generator[None, None, None]:
    try:
        yield
    except BAD_REQUEST_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(error)) from error
    except NOT_FOUND_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except CONFLICT_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except GONE_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_410_GONE, detail=str(error)) from error
    except UNAVAILABLE_ERRORS as error:
        logger.error("experiment_store_unavailable", error=str(error))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error
```

### `SRV/api/experiments/router.py` (full rewrite)

```python
from fastapi import APIRouter, Depends, Query, status

from rag_sdk.vector_stores.base import VectorStore
from rag_server.api.datasets.dependencies import get_dataset_service
from rag_server.api.dependencies import (
    ensure_knowledge_bases_ready_or_http,
    ensure_strategies_available_or_http,
)
from rag_server.api.experiments.dependencies import (
    experiment_errors_to_http,
    get_experiment_execution,
)
from rag_server.api.experiments.schemas import (
    EXPERIMENT_STATUS_URL_TEMPLATE,
    ExperimentSubmission,
)
from rag_server.application.datasets.service import DatasetService
from rag_server.application.infrastructure.resolution import InfrastructureResolver
from rag_server.application.jobs.registry import JobRegistry
from rag_server.application.jobs.schemas import (
    BatchExecution,
    Experiment,
    ExperimentComparison,
    ExperimentRequest,
)
from rag_server.application.jobs.service import (
    build_experiment_comparison,
    load_experiment,
    submit_experiment_job,
)
from rag_server.composition import (
    get_experiment_store,
    get_experiments_registry,
    get_infrastructure_resolver,
    get_settings,
    get_vector_store,
)
from rag_server.config import Settings
from rag_server.infrastructure.app_database.base import ExperimentStore
from rag_server.infrastructure.app_database.schemas import ExperimentSummary

router = APIRouter(prefix="/experiments", tags=["experiments"])

DEFAULT_EXPERIMENT_PAGE_SIZE = 50
MAXIMUM_EXPERIMENT_PAGE_SIZE = 200


@router.post("", status_code=status.HTTP_202_ACCEPTED, response_model=ExperimentSubmission)
async def submit_experiment(
    request: ExperimentRequest,
    settings: Settings = Depends(get_settings),
    vector_store: VectorStore = Depends(get_vector_store),
    execution: BatchExecution = Depends(get_experiment_execution),
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    datasets: DatasetService = Depends(get_dataset_service),
    store: ExperimentStore = Depends(get_experiment_store),
    resolver: InfrastructureResolver = Depends(get_infrastructure_resolver),
) -> ExperimentSubmission:
    ensure_strategies_available_or_http(request.strategies, resolver)
    ensure_knowledge_bases_ready_or_http(
        [request.knowledge_base_id],
        settings,
        vector_store,
        execution.components.embedding_model.model_name,
        request.index_ids,
    )
    with experiment_errors_to_http():
        experiment = submit_experiment_job(
            experiments_registry,
            request,
            dataset=datasets.get_dataset(request.dataset_id),
            knowledge_bases_directory=settings.knowledge_bases_directory,
            execution=execution,
            store=store,
        )
    return ExperimentSubmission(
        experiment_id=experiment.experiment_id,
        name=experiment.name,
        status=experiment.status,
        status_url=EXPERIMENT_STATUS_URL_TEMPLATE.format(experiment_id=experiment.experiment_id),
    )


@router.get("", response_model=list[ExperimentSummary])
def list_experiments(
    limit: int = Query(default=DEFAULT_EXPERIMENT_PAGE_SIZE, ge=1, le=MAXIMUM_EXPERIMENT_PAGE_SIZE),
    store: ExperimentStore = Depends(get_experiment_store),
) -> list[ExperimentSummary]:
    with experiment_errors_to_http():
        return list(store.list_summaries(limit))


@router.get("/{experiment_id}", response_model=Experiment)
def get_experiment(
    experiment_id: str,
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    store: ExperimentStore = Depends(get_experiment_store),
) -> Experiment:
    with experiment_errors_to_http():
        return load_experiment(experiments_registry, store, experiment_id)


@router.get("/{experiment_id}/comparison", response_model=ExperimentComparison)
def compare_experiment(
    experiment_id: str,
    baseline_experiment_id: str = Query(min_length=1),
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    store: ExperimentStore = Depends(get_experiment_store),
) -> ExperimentComparison:
    with experiment_errors_to_http():
        comparison = load_experiment(experiments_registry, store, experiment_id)
        baseline = load_experiment(experiments_registry, store, baseline_experiment_id)
    return build_experiment_comparison(baseline, comparison)
```

`submit_experiment` stays `async def`, because `JobRegistry.track` needs the running loop.

### Removal checklist (run after the edits)

```bash
grep -rn "evaluation_router\|get_evaluation_registry\|state.evaluations\|submit_evaluation_job\|run_evaluation_job\|EvaluationRequest\b\|record_evaluation\|select_cases\|UnknownEvaluationCaseError\|UnknownEvaluationDatasetError\|seed_evaluation_datasets\|EvaluationDataset\b" apps/server/src packages/rag-sdk/src
```

The command must return nothing. Then run `uv run lint-imports` and `uv run pyright`.

## Dependencies

- Module 01: `ExperimentSummary.dataset_name` / `knowledge_base_id`, `UnknownDatasetError`, `Dataset`, `DatasetCase`.
- Module 03: `select_experiment_cases`, `evaluation_case`, the dataset errors.
- Module 04: `get_dataset_service`.

## Integration Notes

The web (module 08) depends on this contract:
- `POST /experiments` body:
  `{name, dataset_id, knowledge_base_id, strategies, index_ids, providers, parameters, baseline_strategy?, case_ids?}`
- `Experiment` JSON:
  - `knowledge_base_id: string`
  - `dataset_name: string`
  - `cases: {case, category, runs}[]`
  - `scorecards`, `status`, `baseline_strategy` and the timestamps (as today)
- `ExperimentSummary` JSON adds `dataset_name: string | null` and `knowledge_base_id: string | null`.
- The history `ExecutionKind "evaluation"` and `EvaluationJob` keep their shape (read-only legacy).

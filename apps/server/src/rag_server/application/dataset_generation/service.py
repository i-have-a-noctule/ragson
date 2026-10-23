import asyncio
from collections.abc import Sequence
from datetime import UTC, datetime
from functools import partial
from uuid import uuid4

from rag_sdk.core.errors import ProviderAuthenticationError, RagSdkError
from rag_sdk.core.progress import ProgressUpdate
from rag_sdk.knowledge.base import KnowledgeBaseLoader
from rag_sdk.language_models.base import LanguageModel
from rag_sdk.tracing.base import TracingRuntime
from rag_sdk.tracing.schemas import ObservationUpdate, RootObservationRequest
from rag_server.agents.dataset_generation.errors import DatasetGenerationAgentError
from rag_server.agents.dataset_generation.pipeline import generate_dataset
from rag_server.agents.dataset_generation.schemas import (
    GENERATION_STEP_SAVING,
    GeneratedCase,
    GenerationInput,
    GenerationOutput,
)
from rag_server.application.dataset_generation.errors import (
    DatasetGenerationTooLargeError,
    UnknownDatasetGenerationError,
)
from rag_server.application.dataset_generation.schemas import (
    DatasetGeneration,
    DatasetGenerationRequest,
)
from rag_server.application.datasets.errors import DatasetError
from rag_server.application.datasets.service import DatasetService
from rag_server.application.jobs.errors import UnknownJobError
from rag_server.application.jobs.registry import JobRegistry
from rag_server.application.jobs.schemas import JobStatus
from rag_server.application.knowledge_base_drafts.storage import (
    read_upload_manifest,
    upload_paths,
)
from rag_server.application.knowledge_bases.service import (
    ensure_knowledge_base_exists,
    load_knowledge_base_bundle,
)
from rag_server.application.providers.factory import ProviderFactory
from rag_server.application.providers.resolution import ProviderSelectionResolver
from rag_server.application.providers.role_schemas import ProviderSelection
from rag_server.config import Settings
from rag_server.infrastructure.app_database.errors import AppDatabaseError
from rag_server.infrastructure.app_database.schemas import (
    MAXIMUM_DATASET_NAME_LENGTH,
    DatasetCase,
    DatasetGenerationSummary,
    TestPlan,
)
from rag_server.logging_config import get_logger

logger = get_logger(__name__)

GENERATION_FAILURE_ERRORS = (
    RagSdkError,
    DatasetGenerationAgentError,
    DatasetError,
    AppDatabaseError,
    OSError,
)
UNEXPECTED_GENERATION_FAILURE = "dataset generation stopped by an unexpected error; see server logs"
SETTLED_GENERATION_STATUSES = (JobStatus.COMPLETED, JobStatus.FAILED)
SINGLE_STEP_TOTAL = 1
DATASET_NAME_TEMPLATE = "{knowledge_base} · generated {day}"
CASE_ID_TEMPLATE = "{knowledge_base_id}-{position:03d}"
TRACE_TAG = "dataset_generation"


# Called from the event loop and worker threads, so each update replaces the whole frozen value.
def _record_progress(generation: DatasetGeneration, update: ProgressUpdate) -> None:
    generation.progress = update


def _record_plan(generation: DatasetGeneration, plan: TestPlan) -> None:
    generation.plan = plan


def _fail(generation: DatasetGeneration, error: Exception) -> None:
    generation.status = JobStatus.FAILED
    generation.error = str(error)
    logger.error(
        "dataset_generation_failed",
        generation_id=generation.generation_id,
        knowledge_base_id=generation.knowledge_base_id,
        error=str(error),
    )


def _settle(generation: DatasetGeneration) -> None:
    if generation.status not in SETTLED_GENERATION_STATUSES:
        generation.status = JobStatus.FAILED
        generation.error = generation.error or UNEXPECTED_GENERATION_FAILURE
    generation.progress = None
    generation.finished_at = datetime.now(UTC)


def _dataset_cases(
    knowledge_base_id: str, generated_cases: Sequence[GeneratedCase]
) -> tuple[DatasetCase, ...]:
    return tuple(
        DatasetCase(
            case_id=CASE_ID_TEMPLATE.format(knowledge_base_id=knowledge_base_id, position=position),
            question=generated_case.question,
            expected_answer=generated_case.expected_answer,
            category=generated_case.query_type.value,
            expected_source_paths=generated_case.expected_source_paths,
        )
        for position, generated_case in enumerate(generated_cases, start=1)
    )


class DatasetGenerationService:
    def __init__(
        self,
        *,
        registry: JobRegistry[DatasetGeneration],
        resolver: ProviderSelectionResolver,
        factory: ProviderFactory,
        datasets: DatasetService,
        loader: KnowledgeBaseLoader,
        settings: Settings,
        tracing: TracingRuntime,
    ) -> None:
        self._registry = registry
        self._resolver = resolver
        self._factory = factory
        self._datasets = datasets
        self._loader = loader
        self._settings = settings
        self._tracing = tracing

    def get(self, generation_id: str) -> DatasetGeneration:
        try:
            return self._registry.get(generation_id)
        except UnknownJobError as error:
            raise UnknownDatasetGenerationError(generation_id=generation_id) from error

    def start(self, request: DatasetGenerationRequest) -> DatasetGeneration:
        ensure_knowledge_base_exists(request.knowledge_base_id, self._settings)
        maximum_cases = self._settings.dataset_generation_max_cases
        if request.case_count > maximum_cases:
            raise DatasetGenerationTooLargeError(
                case_count=request.case_count, maximum_cases=maximum_cases
            )
        key = self._resolver.resolve_tool_calling_language_model(request.language_model)
        language_model = self._factory.language_model(key)
        generation = DatasetGeneration(
            generation_id=uuid4().hex,
            knowledge_base_id=request.knowledge_base_id,
            case_count=request.case_count,
            language_model=ProviderSelection(connection_id=key.connection_id, model=key.model),
            started_at=datetime.now(UTC),
        )
        self._registry.track(generation, self._run(generation, request, language_model))
        logger.info(
            "dataset_generation_started",
            generation_id=generation.generation_id,
            knowledge_base_id=request.knowledge_base_id,
            case_count=request.case_count,
            model=key.model,
        )
        return generation

    async def _run(
        self,
        generation: DatasetGeneration,
        request: DatasetGenerationRequest,
        language_model: LanguageModel,
    ) -> None:
        root_request = RootObservationRequest(
            name=f"{TRACE_TAG}.{request.knowledge_base_id}",
            input=request.model_dump(mode="json"),
            metadata={"model": generation.language_model.model},
            tags=(TRACE_TAG, request.knowledge_base_id),
        )
        try:
            with self._tracing.root_observation(root_request) as root:
                generation.status = JobStatus.RUNNING
                output = await self._generated_output(generation, request, language_model)
                await self._save(generation, request, output)
                root.update(
                    ObservationUpdate(
                        output={"dataset_id": generation.dataset_id},
                        metadata={
                            "cases_kept": generation.cases_kept,
                            "cases_dropped": generation.cases_dropped,
                        },
                    )
                )
        except ProviderAuthenticationError as error:
            _fail(generation, error)
            raise
        except GENERATION_FAILURE_ERRORS as error:
            _fail(generation, error)
        finally:
            _settle(generation)

    async def _generated_output(
        self,
        generation: DatasetGeneration,
        request: DatasetGenerationRequest,
        language_model: LanguageModel,
    ) -> GenerationOutput:
        bundle = await asyncio.to_thread(
            load_knowledge_base_bundle, request.knowledge_base_id, self._loader, self._settings
        )
        output = await generate_dataset(
            GenerationInput(
                bundle=bundle,
                case_count=request.case_count,
                random_seed=self._settings.execution_random_seed,
            ),
            language_model=language_model,
            settings=self._settings,
            progress=partial(_record_progress, generation),
            plan_listener=partial(_record_plan, generation),
        )
        generation.usage = output.usage
        return output

    async def _save(
        self,
        generation: DatasetGeneration,
        request: DatasetGenerationRequest,
        output: GenerationOutput,
    ) -> None:
        _record_progress(
            generation,
            ProgressUpdate(step=GENERATION_STEP_SAVING, done=0, total=SINGLE_STEP_TOTAL),
        )
        finished_at = datetime.now(UTC)
        dataset = await asyncio.to_thread(
            self._datasets.create_generated,
            knowledge_base_id=request.knowledge_base_id,
            name=request.name or self._default_name(request.knowledge_base_id, finished_at),
            description=output.plan.summary,
            cases=_dataset_cases(request.knowledge_base_id, output.cases),
            generation=DatasetGenerationSummary(
                connection_id=generation.language_model.connection_id,
                model=generation.language_model.model,
                plan=output.plan,
                cases_kept=len(output.cases),
                cases_dropped=output.cases_dropped,
                usage=output.usage,
                generated_at=finished_at,
            ),
        )
        generation.dataset_id = dataset.dataset_id
        generation.cases_kept = len(output.cases)
        generation.cases_dropped = output.cases_dropped
        generation.status = JobStatus.COMPLETED
        logger.info(
            "dataset_generation_completed",
            generation_id=generation.generation_id,
            dataset_id=dataset.dataset_id,
            cases_kept=generation.cases_kept,
            cases_dropped=generation.cases_dropped,
        )

    def _default_name(self, knowledge_base_id: str, finished_at: datetime) -> str:
        manifest = read_upload_manifest(upload_paths(knowledge_base_id, self._settings))
        knowledge_base_title = manifest.title if manifest else knowledge_base_id
        return DATASET_NAME_TEMPLATE.format(
            knowledge_base=knowledge_base_title, day=finished_at.date().isoformat()
        )[:MAXIMUM_DATASET_NAME_LENGTH]

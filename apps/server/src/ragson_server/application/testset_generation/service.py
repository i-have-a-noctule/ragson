import asyncio
from collections.abc import Sequence
from datetime import UTC, datetime
from functools import partial
from uuid import uuid4

from ragson_sdk.conversion.page_counting import PdfPages
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.cancellation import finish_before_cancel
from ragson_sdk.core.errors import (
    ProviderAccountPausedError,
    ProviderAuthenticationError,
    ProviderRateLimitError,
    RagSdkError,
)
from ragson_sdk.core.progress import ProgressUpdate
from ragson_sdk.knowledge.base import KnowledgeBaseLoader
from ragson_sdk.knowledge.schemas import KnowledgeBundle
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.tracing.schemas import ObservationUpdate, RootObservationRequest
from ragson_server.agents.testset_generation.depth import DEPTH_PROFILES
from ragson_server.agents.testset_generation.errors import TestsetGenerationAgentError
from ragson_server.agents.testset_generation.pipeline import (
    generate_testset,
    target_case_count_of,
)
from ragson_server.agents.testset_generation.quotas import image_case_count
from ragson_server.agents.testset_generation.schemas import (
    GENERATION_STEP_SAVING,
    GeneratedCase,
    GenerationEvent,
    GenerationEventKind,
    GenerationInput,
    GenerationOutput,
    TestsetGenerationCheckpoint,
)
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.jobs.errors import UnknownJobError
from ragson_server.application.jobs.registry import JobRegistry
from ragson_server.application.jobs.runtime import ConnectionGates
from ragson_server.application.jobs.schemas import JobStatus
from ragson_server.application.knowledge_base_drafts.storage import (
    read_upload_manifest,
    upload_paths,
)
from ragson_server.application.knowledge_bases.service import (
    ensure_knowledge_base_exists,
    load_knowledge_base_bundle,
)
from ragson_server.application.providers.factory import ProviderFactory
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.application.providers.role_schemas import ProviderSelection
from ragson_server.application.testset_generation.checkpoints import (
    AppDatabaseTestsetGenerationCheckpoints,
)
from ragson_server.application.testset_generation.errors import (
    TestsetGenerationNotRunningError,
    TestsetGenerationPausedError,
    TestsetGenerationRateLimitedError,
    TestsetGenerationTooLargeError,
    UnknownTestsetGenerationError,
)
from ragson_server.application.testset_generation.events import GenerationEvents
from ragson_server.application.testset_generation.image_sources import KnowledgeBaseImages
from ragson_server.application.testset_generation.schemas import (
    GenerationImages,
    TestsetGeneration,
    TestsetGenerationRequest,
)
from ragson_server.application.testsets.errors import TestsetError
from ragson_server.application.testsets.service import TestsetService
from ragson_server.config import Settings
from ragson_server.infrastructure.app_database.base import AppDatabaseOpener
from ragson_server.infrastructure.app_database.errors import AppDatabaseError
from ragson_server.infrastructure.app_database.schemas import (
    MAXIMUM_TESTSET_NAME_LENGTH,
    PendingTestsetGeneration,
    TestPlan,
    TestsetCase,
    TestsetGenerationSummary,
)
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

GENERATION_FAILURE_ERRORS = (
    RagSdkError,
    TestsetGenerationAgentError,
    TestsetError,
    AppDatabaseError,
    OSError,
)
UNEXPECTED_GENERATION_FAILURE = "testset generation stopped by an unexpected error; see server logs"
SERVER_STOP_FAILURE = "the server stopped; the next server start continues this generation"
SETTLED_GENERATION_STATUSES = (JobStatus.COMPLETED, JobStatus.FAILED, JobStatus.CANCELLED)
SINGLE_STEP_TOTAL = 1
TESTSET_NAME_TEMPLATE = "{knowledge_base} · generated {day}"
CASE_ID_TEMPLATE = "{knowledge_base_id}-{position:03d}"
TRACE_TAG = "testset_generation"
TEXT_ONLY_MODEL_REASON = "{model} cannot read images, so this test set has no image questions"


def _record_progress(generation: TestsetGeneration, update: ProgressUpdate) -> None:
    generation.progress = update


def _record_plan(generation: TestsetGeneration, plan: TestPlan) -> None:
    generation.plan = plan


def _fail(generation: TestsetGeneration, error: Exception) -> None:
    generation.status = JobStatus.FAILED
    generation.error = str(error)
    logger.error(
        "testset_generation_failed",
        generation_id=generation.generation_id,
        knowledge_base_id=generation.knowledge_base_id,
        error=str(error),
    )


def _complete_from_saved(
    generation: TestsetGeneration, saved: TestsetGenerationCheckpoint, testset_id: str
) -> None:
    generation.testset_id = testset_id
    generation.cases_kept = len(saved.kept)
    generation.cases_dropped = saved.dropped
    generation.usage = saved.usage
    generation.status = JobStatus.COMPLETED
    logger.info(
        "testset_generation_already_saved",
        generation_id=generation.generation_id,
        testset_id=testset_id,
    )


def _stop(generation: TestsetGeneration, *, is_cancelled_by_user: bool) -> None:
    if is_cancelled_by_user:
        generation.status = JobStatus.CANCELLED
        logger.info("testset_generation_cancelled", generation_id=generation.generation_id)
        return
    generation.status = JobStatus.FAILED
    generation.error = SERVER_STOP_FAILURE


def _settle(generation: TestsetGeneration) -> None:
    if generation.status not in SETTLED_GENERATION_STATUSES:
        generation.status = JobStatus.FAILED
        generation.error = generation.error or UNEXPECTED_GENERATION_FAILURE
    generation.progress = None
    generation.finished_at = datetime.now(UTC)


def _testset_cases(
    knowledge_base_id: str, generated_cases: Sequence[GeneratedCase]
) -> tuple[TestsetCase, ...]:
    return tuple(
        TestsetCase(
            case_id=CASE_ID_TEMPLATE.format(knowledge_base_id=knowledge_base_id, position=position),
            question=generated_case.question,
            expected_answer=generated_case.expected_answer,
            category=generated_case.query_type.value,
            expected_source_paths=generated_case.expected_source_paths,
            source_page=generated_case.source_page,
        )
        for position, generated_case in enumerate(generated_cases, start=1)
    )


class TestsetGenerationService:
    def __init__(
        self,
        *,
        registry: JobRegistry[TestsetGeneration],
        resolver: ProviderSelectionResolver,
        factory: ProviderFactory,
        testsets: TestsetService,
        leases: ClientLeases,
        loader: KnowledgeBaseLoader,
        settings: Settings,
        tracing: TracingRuntime,
        open_app_database: AppDatabaseOpener,
        connection_gates: ConnectionGates,
        pdf_pages: PdfPages,
    ) -> None:
        self._registry = registry
        self._resolver = resolver
        self._factory = factory
        self._testsets = testsets
        self._leases = leases
        self._loader = loader
        self._settings = settings
        self._tracing = tracing
        self._open_app_database = open_app_database
        self._connection_gates = connection_gates
        self._pdf_pages = pdf_pages
        self._checkpoints = AppDatabaseTestsetGenerationCheckpoints(
            open_app_database=open_app_database
        )

    def get(self, generation_id: str) -> TestsetGeneration:
        try:
            return self._registry.get(generation_id)
        except UnknownJobError as error:
            raise UnknownTestsetGenerationError(generation_id=generation_id) from error

    def list_all(self) -> list[TestsetGeneration]:
        return sorted(
            self._registry.tracked_jobs(),
            key=lambda generation: generation.started_at,
            reverse=True,
        )

    def events_of(self, generation_id: str) -> GenerationEvents:
        return self.get(generation_id).events

    async def cancel(self, generation_id: str) -> TestsetGeneration:
        """Stops a running generation and answers after it settled; its kept cases are dropped."""
        generation = self.get(generation_id)
        if not await self._registry.cancel(generation_id):
            raise TestsetGenerationNotRunningError(generation_id=generation_id)
        return generation

    async def images_of(
        self, knowledge_base_id: str, selection: ProviderSelection | None
    ) -> GenerationImages:
        """The image questions of each depth, by the same rule as the quota of a generation."""
        key = await self._resolver.resolve_language_model(selection)
        bundle = await self._bundle_of(knowledge_base_id)
        case_counts = {
            depth: target_case_count_of(depth_profile, concept_count=len(bundle.concepts))
            for depth, depth_profile in DEPTH_PROFILES.items()
        }
        image_count = await self._knowledge_base_images(bundle).count_up_to(
            max(
                image_case_count(case_count, image_count=case_count)
                for case_count in case_counts.values()
            )
        )
        return GenerationImages(
            image_count=image_count,
            image_cases={
                depth: image_case_count(case_count, image_count=image_count)
                for depth, case_count in case_counts.items()
            },
            model=key.model,
            reads_images=await self._resolver.reads_images(key),
        )

    async def start(self, request: TestsetGenerationRequest) -> TestsetGeneration:
        ensure_knowledge_base_exists(request.knowledge_base_id, self._settings)
        case_count = DEPTH_PROFILES[request.depth].case_count
        maximum_cases = self._settings.testset_generation_max_cases
        if case_count > maximum_cases:
            raise TestsetGenerationTooLargeError(
                depth=request.depth, case_count=case_count, maximum_cases=maximum_cases
            )
        key = await self._resolver.resolve_tool_calling_language_model(request.language_model)
        language_model = await self._factory.language_model(key)
        generation = TestsetGeneration(
            generation_id=uuid4().hex,
            knowledge_base_id=request.knowledge_base_id,
            knowledge_base_name=await self._knowledge_base_title(request.knowledge_base_id),
            depth=request.depth,
            case_count=case_count,
            language_model=ProviderSelection(connection_id=key.connection_id, model=key.model),
            started_at=datetime.now(UTC),
        )
        await self._save_pending(generation, request.name)
        self._registry.track(
            generation, self._run(generation, request, language_model, self._leases.fork())
        )
        logger.info(
            "testset_generation_started",
            generation_id=generation.generation_id,
            knowledge_base_id=request.knowledge_base_id,
            depth=request.depth,
            case_count=case_count,
            model=key.model,
        )
        return generation

    async def resume(self, pending: PendingTestsetGeneration) -> TestsetGeneration:
        """Continues a generation that a stop interrupted, under its id, from its checkpoint."""
        ensure_knowledge_base_exists(pending.knowledge_base_id, self._settings)
        selection = ProviderSelection(
            connection_id=pending.language_model_connection_id, model=pending.language_model
        )
        key = await self._resolver.resolve_tool_calling_language_model(selection)
        language_model = await self._factory.language_model(key)
        request = TestsetGenerationRequest(
            knowledge_base_id=pending.knowledge_base_id,
            depth=pending.depth,
            name=pending.name,
            language_model=selection,
        )
        generation = TestsetGeneration(
            generation_id=pending.generation_id,
            knowledge_base_id=pending.knowledge_base_id,
            knowledge_base_name=await self._knowledge_base_title(pending.knowledge_base_id),
            depth=pending.depth,
            case_count=pending.case_count,
            language_model=selection,
            started_at=pending.started_at,
        )
        generation.events.add(
            GenerationEvent(kind=GenerationEventKind.RESUMED, at=datetime.now(UTC))
        )
        self._registry.track(
            generation, self._run(generation, request, language_model, self._leases.fork())
        )
        logger.info(
            "testset_generation_resumed",
            generation_id=generation.generation_id,
            knowledge_base_id=pending.knowledge_base_id,
        )
        return generation

    async def forget_saved_progress(self, generation_id: str) -> None:
        async with self._open_app_database() as app_database:
            await app_database.testset_generations.delete_pending(generation_id)
            await app_database.testset_generations.clear_checkpoint(generation_id)

    async def _save_pending(self, generation: TestsetGeneration, name: str | None) -> None:
        pending = PendingTestsetGeneration(
            generation_id=generation.generation_id,
            knowledge_base_id=generation.knowledge_base_id,
            depth=generation.depth,
            name=name,
            language_model_connection_id=generation.language_model.connection_id,
            language_model=generation.language_model.model,
            case_count=generation.case_count,
            started_at=generation.started_at,
        )
        async with self._open_app_database() as app_database:
            await app_database.testset_generations.save_pending(pending)

    async def _run(
        self,
        generation: TestsetGeneration,
        request: TestsetGenerationRequest,
        language_model: LanguageModel,
        leases: ClientLeases,
    ) -> None:
        async with leases:
            await self._generate(generation, request, language_model)

    async def _generate(
        self,
        generation: TestsetGeneration,
        request: TestsetGenerationRequest,
        language_model: LanguageModel,
    ) -> None:
        root_request = RootObservationRequest(
            name=f"{TRACE_TAG}.{request.knowledge_base_id}",
            input=request.model_dump(mode="json"),
            metadata={"model": generation.language_model.model},
            tags=(TRACE_TAG, request.knowledge_base_id),
        )
        keeps_saved_progress = False
        try:
            with self._tracing.root_observation(root_request) as root:
                generation.status = JobStatus.RUNNING
                saved = await self._checkpoints.load(generation.generation_id)
                if saved is not None and saved.testset_id is not None:
                    _complete_from_saved(generation, saved, saved.testset_id)
                else:
                    output = await self._generated_output(generation, request, language_model)
                    await finish_before_cancel(self._save(generation, request, output))
                root.update(
                    ObservationUpdate(
                        output={"testset_id": generation.testset_id},
                        metadata={
                            "cases_kept": generation.cases_kept,
                            "cases_dropped": generation.cases_dropped,
                        },
                    )
                )
        except ProviderAccountPausedError as error:
            _fail(generation, TestsetGenerationPausedError(cause=str(error)))
            keeps_saved_progress = True
        except ProviderAuthenticationError as error:
            _fail(generation, error)
            raise
        except ProviderRateLimitError:
            _fail(generation, TestsetGenerationRateLimitedError())
            keeps_saved_progress = True
        except GENERATION_FAILURE_ERRORS as error:
            _fail(generation, error)
        except asyncio.CancelledError:
            # A server stop keeps the job for the next boot; only a cancel by the user forgets it.
            is_cancelled_by_user = self._registry.is_cancel_requested(generation.generation_id)
            keeps_saved_progress = not is_cancelled_by_user
            _stop(generation, is_cancelled_by_user=is_cancelled_by_user)
            raise
        finally:
            _settle(generation)
            generation.events.close()
            if not keeps_saved_progress:
                await finish_before_cancel(self._forget_saved_progress_of(generation))

    async def _forget_saved_progress_of(self, generation: TestsetGeneration) -> None:
        try:
            await self.forget_saved_progress(generation.generation_id)
        except AppDatabaseError:
            logger.exception(
                "testset_generation_progress_not_forgotten",
                generation_id=generation.generation_id,
            )

    async def _generated_output(
        self,
        generation: TestsetGeneration,
        request: TestsetGenerationRequest,
        language_model: LanguageModel,
    ) -> GenerationOutput:
        bundle = await self._bundle_of(request.knowledge_base_id)
        knowledge_base_images = self._knowledge_base_images(bundle)
        images = [source async for source in knowledge_base_images.sources()]
        is_text_only = await self._is_text_only(generation.language_model)
        output = await generate_testset(
            GenerationInput(
                generation_id=generation.generation_id,
                bundle=bundle,
                images=() if is_text_only else tuple(images),
                depth_profile=DEPTH_PROFILES[request.depth],
                random_seed=self._settings.execution_random_seed,
            ),
            language_model=language_model,
            settings=self._settings,
            progress=partial(_record_progress, generation),
            plan_listener=partial(_record_plan, generation),
            checkpoints=self._checkpoints,
            call_gate=partial(
                self._connection_gates.hold, [generation.language_model.connection_id]
            ),
            event_listener=generation.events.add,
            read_image=knowledge_base_images.read,
        )
        generation.usage = output.usage
        if images and is_text_only:
            reason = TEXT_ONLY_MODEL_REASON.format(model=generation.language_model.model)
            return output.model_copy(update={"images_skipped_reason": reason})
        return output

    async def _bundle_of(self, knowledge_base_id: str) -> KnowledgeBundle:
        return await run_blocking(
            BlockingPool.FILES_AND_CPU,
            load_knowledge_base_bundle,
            knowledge_base_id,
            self._loader,
            self._settings,
        )

    def _knowledge_base_images(self, bundle: KnowledgeBundle) -> KnowledgeBaseImages:
        return KnowledgeBaseImages(
            bundle=bundle,
            knowledge_base_root=self._settings.knowledge_bases_directory / bundle.knowledge_base_id,
            pdf_pages=self._pdf_pages,
        )

    async def _is_text_only(self, selection: ProviderSelection) -> bool:
        """Only an explicit "no" counts: a model that the catalog does not know gets a try."""
        key = await self._resolver.resolve_language_model(selection)
        return await self._resolver.reads_images(key) is False

    async def _save(
        self,
        generation: TestsetGeneration,
        request: TestsetGenerationRequest,
        output: GenerationOutput,
    ) -> None:
        _record_progress(
            generation,
            ProgressUpdate(step=GENERATION_STEP_SAVING, done=0, total=SINGLE_STEP_TOTAL),
        )
        finished_at = datetime.now(UTC)
        testset = await self._testsets.create_generated(
            knowledge_base_id=request.knowledge_base_id,
            name=request.name or await self._default_name(request.knowledge_base_id, finished_at),
            description=output.plan.summary,
            cases=_testset_cases(request.knowledge_base_id, output.cases),
            generation=TestsetGenerationSummary(
                connection_id=generation.language_model.connection_id,
                model=generation.language_model.model,
                plan=output.plan,
                cases_kept=len(output.cases),
                cases_dropped=output.cases_dropped,
                usage=output.usage,
                generated_at=finished_at,
                depth=request.depth,
                images_skipped_reason=output.images_skipped_reason,
            ),
        )
        await self._record_saved_testset(generation.generation_id, testset.testset_id)
        generation.events.add(
            GenerationEvent(
                kind=GenerationEventKind.SAVED,
                at=datetime.now(UTC),
                case_count=len(output.cases),
            )
        )
        generation.testset_id = testset.testset_id
        generation.cases_kept = len(output.cases)
        generation.cases_dropped = output.cases_dropped
        generation.status = JobStatus.COMPLETED
        logger.info(
            "testset_generation_completed",
            generation_id=generation.generation_id,
            testset_id=testset.testset_id,
            cases_kept=generation.cases_kept,
            cases_dropped=generation.cases_dropped,
        )

    async def _record_saved_testset(self, generation_id: str, testset_id: str) -> None:
        saved = await self._checkpoints.load(generation_id)
        if saved is not None:
            await self._checkpoints.save(saved.model_copy(update={"testset_id": testset_id}))

    async def _knowledge_base_title(self, knowledge_base_id: str) -> str:
        manifest = await run_blocking(
            BlockingPool.FILES_AND_CPU,
            read_upload_manifest,
            upload_paths(knowledge_base_id, self._settings),
        )
        return manifest.title if manifest else knowledge_base_id

    async def _default_name(self, knowledge_base_id: str, finished_at: datetime) -> str:
        return TESTSET_NAME_TEMPLATE.format(
            knowledge_base=await self._knowledge_base_title(knowledge_base_id),
            day=finished_at.date().isoformat(),
        )[:MAXIMUM_TESTSET_NAME_LENGTH]

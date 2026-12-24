import asyncio
from collections.abc import AsyncIterator, Sequence
from contextlib import asynccontextmanager
from dataclasses import replace
from datetime import UTC, datetime
from typing import override

from ragson_sdk.language_models.errors import LanguageModelRateLimitError
from ragson_sdk.language_models.schemas import CompletionRequest, CompletionResult
from ragson_sdk.testing.language_models import FakeLanguageModel
from ragson_server.agents.testset_generation.schemas import (
    GeneratedCase,
    TestsetGenerationCheckpoint,
)
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.jobs.registry import JobRegistry
from ragson_server.application.jobs.runtime import ConnectionGates
from ragson_server.application.jobs.schemas import JobStatus
from ragson_server.application.testset_generation.resume import resume_testset_generations
from ragson_server.application.testset_generation.schemas import (
    TestsetGeneration,
    TestsetGenerationRequest,
)
from ragson_server.application.testset_generation.service import TestsetGenerationService
from ragson_server.application.testsets.service import TestsetService
from ragson_server.infrastructure.app_database.schemas import (
    PendingTestsetGeneration,
    QueryType,
    QueryTypeQuota,
    TestPlan,
    TestsetDepth,
    TestsetSummaryQuery,
)
from tests.conftest import (
    DEMO_KNOWLEDGE_BASE_ID,
    FakeProviderSelectionResolver,
    TestHarness,
    build_harness,
    write_demo_bundle,
)
from tests.test_testset_generation import (
    FakeProviderFactory,
    bm25_case,
    scripted_generation_model,
)

INTERRUPTED_GENERATION_ID = "interrupted"
RUNS_PER_CONNECTION = 4
SETTLE_TIMEOUT_SECONDS = 10
POLL_INTERVAL_SECONDS = 0.01
# Enough event loop turns for a stop to land in every step of the agent run before the model call.
STOP_POINTS = 30


class WaitingLanguageModel(FakeLanguageModel):
    """Answers no call, so a generation stays running until it is cancelled."""

    @override
    async def _complete(self, request: CompletionRequest) -> CompletionResult:
        await asyncio.Event().wait()
        raise AssertionError("a waiting model never answers")


class StoppingGates(ConnectionGates):
    """Stops the server a number of event loop turns after an agent run takes its slot."""

    def __init__(self, *, registry: JobRegistry, turns: int) -> None:
        super().__init__(runs_per_connection=RUNS_PER_CONNECTION)
        self._registry = registry
        self._turns = turns
        self.stopping: asyncio.Task[None] | None = None

    @override
    @asynccontextmanager
    async def hold(self, connection_ids: Sequence[str]) -> AsyncIterator[None]:
        async with super().hold(connection_ids):
            self.stopping = asyncio.create_task(self._stop())
            yield

    async def _stop(self) -> None:
        for _ in range(self._turns):
            await asyncio.sleep(0)
        await self._registry.cancel_running()


def generation_service(
    harness: TestHarness,
    language_model: FakeLanguageModel,
    registry: JobRegistry,
    connection_gates: ConnectionGates | None = None,
) -> TestsetGenerationService:
    return TestsetGenerationService(
        registry=registry,
        resolver=FakeProviderSelectionResolver(),  # pyright: ignore[reportArgumentType]
        factory=FakeProviderFactory(language_model),  # pyright: ignore[reportArgumentType]
        testsets=TestsetService(
            store=harness.app_database.testsets,
            knowledge_bases_directory=harness.settings.knowledge_bases_directory,
        ),
        leases=ClientLeases(),
        loader=harness.knowledge_base_loader,
        settings=harness.settings,
        tracing=harness.tracing,
        open_app_database=harness.open_app_database,
        connection_gates=connection_gates
        or ConnectionGates(runs_per_connection=RUNS_PER_CONNECTION),
    )


def pending_generation(knowledge_base_id: str) -> PendingTestsetGeneration:
    return PendingTestsetGeneration(
        generation_id=INTERRUPTED_GENERATION_ID,
        knowledge_base_id=knowledge_base_id,
        depth=TestsetDepth.QUICK,
        name="Resumed after a restart",
        language_model_connection_id="env:fake",
        language_model="fake-chat",
        case_count=1,
        started_at=datetime.now(UTC),
    )


async def save_interrupted_generation(
    harness: TestHarness, knowledge_base_id: str, *, testset_id: str | None = None
) -> None:
    plan = TestPlan(
        summary="One lexical fact.",
        quotas=(QueryTypeQuota(query_type=QueryType.SINGLE_HOP_FACT, count=1, rationale="Base."),),
    )
    checkpoint = TestsetGenerationCheckpoint(
        generation_id=INTERRUPTED_GENERATION_ID,
        plan=plan,
        kept=(GeneratedCase.model_validate(bm25_case("What kind of ranking is BM25?")),),
        testset_id=testset_id,
    )
    store = harness.app_database.testset_generations
    await store.save_pending(pending_generation(knowledge_base_id))
    await store.save_checkpoint(INTERRUPTED_GENERATION_ID, checkpoint.model_dump_json())


async def settled(registry: JobRegistry, generation_id: str) -> TestsetGeneration:
    async with asyncio.timeout(SETTLE_TIMEOUT_SECONDS):
        while registry.is_running(generation_id):
            await asyncio.sleep(POLL_INTERVAL_SECONDS)
    generation = registry.get(generation_id)
    assert isinstance(generation, TestsetGeneration)
    return generation


async def saved_progress_of(harness: TestHarness, generation_id: str) -> tuple[bool, bool]:
    store = harness.app_database.testset_generations
    pending_ids = {pending.generation_id for pending in await store.list_pending()}
    has_checkpoint = await store.load_checkpoint(generation_id) is not None
    return generation_id in pending_ids, has_checkpoint


async def test_the_boot_resumes_a_generation_from_its_checkpoint_without_new_calls(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    await save_interrupted_generation(harness, DEMO_KNOWLEDGE_BASE_ID)
    language_model = FakeLanguageModel()
    registry: JobRegistry[TestsetGeneration] = JobRegistry()

    await resume_testset_generations(
        generation_service(harness, language_model, registry), harness.open_app_database
    )
    generation = await settled(registry, INTERRUPTED_GENERATION_ID)

    assert generation.status is JobStatus.COMPLETED, generation.error
    assert generation.cases_kept == 1
    assert language_model.requests == []
    assert await saved_progress_of(harness, INTERRUPTED_GENERATION_ID) == (False, False)
    assert generation.testset_id is not None
    testset = await harness.app_database.testsets.get(generation.testset_id)
    assert testset.name == "Resumed after a restart"


async def test_a_generation_whose_knowledge_base_is_gone_is_forgotten(tmp_path):
    harness = build_harness(tmp_path)
    await save_interrupted_generation(harness, "deleted_knowledge_base")
    registry: JobRegistry[TestsetGeneration] = JobRegistry()

    await resume_testset_generations(
        generation_service(harness, FakeLanguageModel(), registry), harness.open_app_database
    )

    assert registry.tracked_jobs() == ()
    assert await saved_progress_of(harness, INTERRUPTED_GENERATION_ID) == (False, False)


async def test_a_server_stop_keeps_the_saved_progress_and_a_cancel_forgets_it(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    request = TestsetGenerationRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID)
    stopped_registry: JobRegistry[TestsetGeneration] = JobRegistry()
    stopped = await generation_service(harness, WaitingLanguageModel(), stopped_registry).start(
        request
    )
    cancelled_registry: JobRegistry[TestsetGeneration] = JobRegistry()
    cancelled = await generation_service(harness, WaitingLanguageModel(), cancelled_registry).start(
        request
    )

    await stopped_registry.cancel_running()
    await cancelled_registry.cancel(cancelled.generation_id)

    assert await saved_progress_of(harness, stopped.generation_id) == (True, False)
    assert await saved_progress_of(harness, cancelled.generation_id) == (False, False)
    assert stopped.status is JobStatus.FAILED
    assert "next server start continues" in (stopped.error or "")
    assert cancelled.status is JobStatus.CANCELLED
    assert cancelled.error is None


async def test_a_stop_at_any_point_of_an_agent_run_keeps_the_saved_progress(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    request = TestsetGenerationRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID)

    for turns in range(STOP_POINTS):
        registry: JobRegistry[TestsetGeneration] = JobRegistry()
        gates = StoppingGates(registry=registry, turns=turns)
        service = generation_service(harness, WaitingLanguageModel(), registry, gates)
        generation = await service.start(request)
        async with asyncio.timeout(SETTLE_TIMEOUT_SECONDS):
            while gates.stopping is None:
                await asyncio.sleep(POLL_INTERVAL_SECONDS)
            await gates.stopping

        assert await saved_progress_of(harness, generation.generation_id) == (True, False), turns
        assert "next server start continues" in (generation.error or ""), turns


async def test_a_generation_that_stays_rate_limited_fails_but_keeps_its_cases(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    harness = replace(
        harness,
        settings=harness.settings.model_copy(
            update={"testset_generation_rate_limit_wait_seconds": ()}
        ),
    )
    language_model = scripted_generation_model()
    plan_and_first_batch = 2
    del language_model.tool_script[plan_and_first_batch:]
    language_model.tool_script.append(LanguageModelRateLimitError("slow down"))
    registry: JobRegistry[TestsetGeneration] = JobRegistry()

    started = await generation_service(harness, language_model, registry).start(
        TestsetGenerationRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID)
    )
    generation = await settled(registry, started.generation_id)

    assert generation.status is JobStatus.FAILED
    assert "next server start continues" in (generation.error or "")
    assert await saved_progress_of(harness, started.generation_id) == (True, True)
    payload = await harness.app_database.testset_generations.load_checkpoint(started.generation_id)
    assert payload is not None
    assert len(TestsetGenerationCheckpoint.model_validate_json(payload).kept) == 4


async def test_a_generation_stopped_after_its_save_is_not_saved_twice(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    await save_interrupted_generation(harness, DEMO_KNOWLEDGE_BASE_ID, testset_id="already-saved")
    registry: JobRegistry[TestsetGeneration] = JobRegistry()
    testsets_before = await harness.app_database.testsets.list_summaries(TestsetSummaryQuery())

    await resume_testset_generations(
        generation_service(harness, FakeLanguageModel(), registry), harness.open_app_database
    )
    generation = await settled(registry, INTERRUPTED_GENERATION_ID)

    assert generation.status is JobStatus.COMPLETED
    assert generation.testset_id == "already-saved"
    assert await harness.app_database.testsets.list_summaries(TestsetSummaryQuery()) == (
        testsets_before
    )
    assert await saved_progress_of(harness, INTERRUPTED_GENERATION_ID) == (False, False)

import random
from collections import Counter
from collections.abc import Awaitable, Callable, Sequence
from datetime import UTC, datetime
from functools import partial

from pydantic_ai.exceptions import AgentRunError
from pydantic_ai.usage import UsageLimits

from ragson_sdk.core.batching import batched
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.errors import ProviderAccountPausedError, ProviderRateLimitError
from ragson_sdk.core.progress import ProgressListener, ProgressUpdate
from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.integrations.pydantic_ai.language_model_adapter import LanguageModelAgentModel
from ragson_sdk.knowledge.schemas import ConceptDoc, KnowledgeBundle
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.language_models.errors import LanguageModelRequestError
from ragson_server.agents.testset_generation.agents import case_writing_agent, planning_agent
from ragson_server.agents.testset_generation.checkpoints import TestsetGenerationCheckpoints
from ragson_server.agents.testset_generation.concept_trust import current_concept_paths
from ragson_server.agents.testset_generation.depth import DepthProfile
from ragson_server.agents.testset_generation.errors import (
    EmptyKnowledgeBaseError,
    GenerationRunError,
    NoUsableCasesError,
)
from ragson_server.agents.testset_generation.evidence import (
    evidence_failure,
    with_fixed_unanswerable_answer,
)
from ragson_server.agents.testset_generation.image_cases import ImageCaseWriter
from ragson_server.agents.testset_generation.profiling import knowledge_base_profile
from ragson_server.agents.testset_generation.prompts import CaseWritingPrompt, TestPlanPrompt
from ragson_server.agents.testset_generation.provider_waits import (
    CallGate,
    gated_call,
    with_rate_limit_waits,
)
from ragson_server.agents.testset_generation.quotas import normalised_quotas
from ragson_server.agents.testset_generation.sampling import image_key, seed_key, seed_sets
from ragson_server.agents.testset_generation.schemas import (
    GENERATION_STEP_PLANNING,
    GENERATION_STEP_READING,
    GENERATION_STEP_WRITING,
    CaseWritingPromptRequest,
    GeneratedCase,
    GenerationEvent,
    GenerationEventKind,
    GenerationEventListener,
    GenerationInput,
    GenerationOutput,
    ImageReader,
    ImageSource,
    KnowledgeBaseProfile,
    SeedSet,
    TestPlanPromptRequest,
    TestsetGenerationCheckpoint,
)
from ragson_server.agents.testset_generation.tools import PlanningDeps
from ragson_server.config import Settings
from ragson_server.infrastructure.app_database.schemas import QueryType, QueryTypeQuota, TestPlan
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

SEED_REUSES_PER_CONCEPT = 3
INITIAL_WRITING_ROUNDS = 1
SINGLE_STEP_TOTAL = 1
PLANNING_STEP = "plan the test mix"
IMAGE_TRIES_PER_CASE = 3
# One failure can be a short outage or a file that is too large; two mean that the model refuses.
MAXIMUM_IMAGE_FAILURES_IN_A_ROW = 2
IMAGE_CALLS_FAILED_REASON = "{model} failed on the images, so Ragson left out image questions"
IMAGE_CASES_REFUSED_REASON = "{kept} of {planned} image questions passed the check"


def _report_rate_limit_wait(
    knowledge_base_id: str,
    attempt_count: int,
    event_listener: GenerationEventListener,
    seconds: float,
    attempt: int,
) -> None:
    logger.warning(
        "testset_generation_rate_limit_wait",
        knowledge_base_id=knowledge_base_id,
        wait_seconds=seconds,
        attempt=attempt,
    )
    event_listener(
        GenerationEvent(
            kind=GenerationEventKind.RATE_LIMIT_WAIT,
            at=datetime.now(UTC),
            wait_seconds=seconds,
            attempt=attempt,
            attempt_count=attempt_count,
        )
    )


def _report_planner_tool_call(
    event_listener: GenerationEventListener, tool_name: str, concept_path: str | None
) -> None:
    event_listener(
        GenerationEvent(
            kind=GenerationEventKind.PLANNER_TOOL_CALL,
            at=datetime.now(UTC),
            tool_name=tool_name,
            concept_path=concept_path,
        )
    )


def target_case_count_of(depth_profile: DepthProfile, *, concept_count: int) -> int:
    return min(depth_profile.case_count, concept_count * SEED_REUSES_PER_CONCEPT)


async def _planned_test_mix(
    profile: KnowledgeBaseProfile,
    bundle: KnowledgeBundle,
    target_case_count: int,
    *,
    depth_profile: DepthProfile,
    language_model: LanguageModel,
    settings: Settings,
    call_gate: CallGate,
    event_listener: GenerationEventListener,
) -> tuple[TestPlan, ModelUsage]:
    prompt = TestPlanPrompt()
    prompt_request = TestPlanPromptRequest(
        profile=profile, case_count=target_case_count, query_types=depth_profile.query_types
    )
    model = LanguageModelAgentModel(
        language_model=language_model,
        prompt_name=prompt.name,
        prompt_version=prompt.version(prompt_request),
    )
    agent = planning_agent(
        model,
        instructions=prompt.instruction(prompt_request),
        output_retries=settings.agent_output_retries,
    )
    # A wait runs the whole planner again, so its earlier tool calls are paid again; the
    # planner is one short run, so this costs less than waits inside the model adapter.
    planner_run = partial(
        agent.run,
        prompt.data(prompt_request),
        deps=PlanningDeps(
            bundle=bundle,
            concept_characters=settings.testset_generation_concept_characters,
            on_tool_call=partial(_report_planner_tool_call, event_listener),
        ),
        usage_limits=UsageLimits(request_limit=settings.agent_request_limit),
    )
    try:
        run = await with_rate_limit_waits(
            partial(gated_call, call_gate, planner_run),
            wait_seconds=settings.testset_generation_rate_limit_wait_seconds,
            on_wait=partial(
                _report_rate_limit_wait,
                bundle.knowledge_base_id,
                len(settings.testset_generation_rate_limit_wait_seconds),
                event_listener,
            ),
        )
    except AgentRunError as error:
        raise GenerationRunError(step=PLANNING_STEP, reason=str(error)) from error
    quotas = normalised_quotas(
        run.output.plan, profile, target_case_count, depth_profile.query_types
    )
    return run.output.plan.model_copy(update={"quotas": quotas}), model.usage


class CaseWriter:
    def __init__(
        self,
        *,
        bundle: KnowledgeBundle,
        language_model: LanguageModel,
        settings: Settings,
        depth_profile: DepthProfile,
        target_case_count: int,
        random_seed: int,
        now: datetime,
        progress: ProgressListener,
        checkpoints: TestsetGenerationCheckpoints,
        checkpoint: TestsetGenerationCheckpoint,
        call_gate: CallGate,
        event_listener: GenerationEventListener,
        images: Sequence[ImageSource],
        read_image: ImageReader,
    ) -> None:
        self._bundle = bundle
        self._language_model = language_model
        self._settings = settings
        self._depth_profile = depth_profile
        self._target_case_count = target_case_count
        # A resumed run draws new seeds: the same seed would give the done seeds again.
        self._rng = random.Random(random_seed + len(checkpoint.done_seed_keys))
        self._now = now
        self._progress = progress
        self._checkpoints = checkpoints
        self._checkpoint = checkpoint
        self._call_gate = call_gate
        self._event_listener = event_listener
        # A seed key repeats (an unanswerable seed has no concepts), so each is skipped as
        # many times as it was written before the resume.
        self._skips_left = Counter(checkpoint.done_seed_keys)
        self._concepts_by_path: dict[str, ConceptDoc] = {
            concept.path: concept for concept in bundle.concepts
        }
        self._current_paths = current_concept_paths(bundle.concepts, now)
        self.kept: list[GeneratedCase] = list(checkpoint.kept)
        self.dropped = checkpoint.dropped
        self.usage = checkpoint.usage
        self._images = tuple(images)
        self._read_image = read_image
        self._image_case_writer = ImageCaseWriter(
            language_model=language_model,
            settings=settings,
            run_call=self._waited_call,
            record_usage=self._record_usage,
        )
        self._image_failures_in_a_row = checkpoint.image_failures_in_a_row

    async def write(self, quotas: Sequence[QueryTypeQuota]) -> None:
        self._report_progress()
        writing_rounds = INITIAL_WRITING_ROUNDS + self._settings.testset_generation_top_up_rounds
        for _ in range(writing_rounds):
            missing_quotas = self._missing_quotas(quotas)
            if not missing_quotas:
                return
            for quota in missing_quotas:
                await self._write_quota(quota)

    def images_skipped_reason(self, quotas: Sequence[QueryTypeQuota]) -> str | None:
        planned = sum(quota.count for quota in quotas if quota.query_type is QueryType.IMAGE)
        kept = sum(case.query_type is QueryType.IMAGE for case in self.kept)
        if kept >= planned:
            return None
        if self._image_failures_in_a_row > 0:
            return IMAGE_CALLS_FAILED_REASON.format(model=self._language_model.model_name)
        return IMAGE_CASES_REFUSED_REASON.format(kept=kept, planned=planned)

    def _missing_quotas(self, quotas: Sequence[QueryTypeQuota]) -> list[QueryTypeQuota]:
        kept_per_type = Counter(case.query_type for case in self.kept)
        return [
            quota.model_copy(update={"count": quota.count - kept_per_type[quota.query_type]})
            for quota in quotas
            if quota.count > kept_per_type[quota.query_type]
        ]

    async def _write_quota(self, quota: QueryTypeQuota) -> None:
        if quota.query_type is QueryType.IMAGE:
            await self._write_image_quota(quota)
            return
        seeds = seed_sets(
            quota.query_type,
            quota.count,
            self._bundle,
            rng=self._rng,
            now=self._now,
            focus_paths=quota.focus_concept_paths,
        )
        new_seeds = [seed for seed in seeds if not self._skips_done_seed(seed)]
        wanted_of_type = len(self._kept_of_type(quota)) + quota.count
        for seed_batch in batched(new_seeds, self._settings.testset_generation_batch_size):
            kept_before = len(self.kept)
            dropped_before = self.dropped
            cases = await self._written_cases(seed_batch)
            for case in cases:
                self._keep_or_drop(case, quota, wanted_of_type)
            await self._save_checkpoint([seed_key(seed) for seed in seed_batch])
            self._report_batch(
                quota.query_type,
                kept=len(self.kept) - kept_before,
                dropped=self.dropped - dropped_before,
            )

    async def _write_image_quota(self, quota: QueryTypeQuota) -> None:
        """Tries a few images for each missing question, until the model refuses them."""
        done_keys = set(self._checkpoint.done_seed_keys)
        new_images = [image for image in self._images if image_key(image) not in done_keys]
        tried_count = len(self._images) - len(new_images)
        wanted = len(self._kept_of_type(quota)) + quota.count
        self._rng.shuffle(new_images)
        for source in new_images[: max(0, wanted * IMAGE_TRIES_PER_CASE - tried_count)]:
            refuses_images = self._image_failures_in_a_row >= MAXIMUM_IMAGE_FAILURES_IN_A_ROW
            if refuses_images or len(self._kept_of_type(quota)) == wanted:
                return
            case = await self._image_case(source)
            if case is None:
                self.dropped += 1
            else:
                self.kept.append(case)
            await self._save_checkpoint([image_key(source)])
            self._report_batch(
                quota.query_type, kept=int(case is not None), dropped=int(case is None)
            )

    async def _image_case(self, source: ImageSource) -> GeneratedCase | None:
        image = await self._read_image(source)
        if image is None:
            return None
        try:
            case = await self._image_case_writer.case_of(
                source,
                image,
                persona=self._rng.choice(self._depth_profile.personas),
                style=self._rng.choice(self._depth_profile.styles),
            )
        except (ProviderRateLimitError, ProviderAccountPausedError):
            raise
        except LanguageModelRequestError as error:
            self._image_failures_in_a_row += 1
            logger.warning(
                "testset_image_call_failed",
                knowledge_base_id=self._bundle.knowledge_base_id,
                asset_path=source.asset_path,
                error=str(error),
            )
            return None
        except AgentRunError as error:
            logger.warning(
                "testset_image_case_failed",
                knowledge_base_id=self._bundle.knowledge_base_id,
                asset_path=source.asset_path,
                error=str(error),
            )
            return None
        self._image_failures_in_a_row = 0
        return case

    def _skips_done_seed(self, seed: SeedSet) -> bool:
        key = seed_key(seed)
        if self._skips_left[key] == 0:
            return False
        self._skips_left[key] -= 1
        return True

    async def _save_checkpoint(self, new_seed_keys: Sequence[str]) -> None:
        self._checkpoint = self._checkpoint.model_copy(
            update={
                "kept": tuple(self.kept),
                "dropped": self.dropped,
                "usage": self.usage,
                "image_failures_in_a_row": self._image_failures_in_a_row,
                "done_seed_keys": (
                    *self._checkpoint.done_seed_keys,
                    *new_seed_keys,
                ),
            }
        )
        await self._checkpoints.save(self._checkpoint)

    async def _written_cases(self, seed_batch: tuple[SeedSet, ...]) -> tuple[GeneratedCase, ...]:
        prompt = CaseWritingPrompt()
        prompt_request = CaseWritingPromptRequest(
            seed_sets=seed_batch,
            concept_characters=self._settings.testset_generation_concept_characters,
            personas=self._depth_profile.personas,
            styles=self._depth_profile.styles,
        )
        model = LanguageModelAgentModel(
            language_model=self._language_model,
            prompt_name=prompt.name,
            prompt_version=prompt.version(prompt_request),
        )
        agent = case_writing_agent(
            model,
            instructions=prompt.instruction(prompt_request),
            output_retries=self._settings.agent_output_retries,
        )
        batch_run = partial(
            agent.run,
            prompt.data(prompt_request),
            usage_limits=UsageLimits(request_limit=self._settings.agent_request_limit),
        )
        try:
            run = await self._waited_call(batch_run)
        except AgentRunError as error:
            logger.warning(
                "testset_case_batch_failed",
                knowledge_base_id=self._bundle.knowledge_base_id,
                query_type=seed_batch[0].query_type.value,
                seeds=len(seed_batch),
                error=str(error),
            )
            self.dropped += len(seed_batch)
            return ()
        finally:
            self._record_usage(model.usage)
        return run.output.cases

    async def _waited_call[Result](self, call: Callable[[], Awaitable[Result]]) -> Result:
        return await with_rate_limit_waits(
            partial(gated_call, self._call_gate, call),
            wait_seconds=self._settings.testset_generation_rate_limit_wait_seconds,
            on_wait=partial(
                _report_rate_limit_wait,
                self._bundle.knowledge_base_id,
                len(self._settings.testset_generation_rate_limit_wait_seconds),
                self._event_listener,
            ),
        )

    def _record_usage(self, usage: ModelUsage) -> None:
        self.usage = self.usage.plus(usage)

    def _keep_or_drop(self, case: GeneratedCase, quota: QueryTypeQuota, wanted: int) -> None:
        fixed_case = with_fixed_unanswerable_answer(case)
        failure = evidence_failure(
            fixed_case, self._concepts_by_path, current_paths=self._current_paths
        )
        is_wanted = fixed_case.query_type is quota.query_type and (
            len(self._kept_of_type(quota)) < wanted
        )
        if failure is None and is_wanted:
            self.kept.append(fixed_case)
            return
        self.dropped += 1
        logger.info(
            "testset_case_dropped",
            knowledge_base_id=self._bundle.knowledge_base_id,
            query_type=fixed_case.query_type.value,
            reason=failure or "not the requested query type",
        )

    def _kept_of_type(self, quota: QueryTypeQuota) -> list[GeneratedCase]:
        return [case for case in self.kept if case.query_type is quota.query_type]

    def _report_batch(self, query_type: QueryType, *, kept: int, dropped: int) -> None:
        self._event_listener(
            GenerationEvent(
                kind=GenerationEventKind.BATCH_WRITTEN,
                at=datetime.now(UTC),
                query_type=query_type,
                kept=kept,
                dropped=dropped,
            )
        )
        self._report_progress()

    def _report_progress(self) -> None:
        self._progress(
            ProgressUpdate(
                step=GENERATION_STEP_WRITING,
                done=min(len(self.kept), self._target_case_count),
                total=self._target_case_count,
            )
        )


async def _planned_checkpoint(
    generation_input: GenerationInput,
    profile: KnowledgeBaseProfile,
    target_case_count: int,
    *,
    language_model: LanguageModel,
    settings: Settings,
    progress: ProgressListener,
    checkpoints: TestsetGenerationCheckpoints,
    call_gate: CallGate,
    event_listener: GenerationEventListener,
) -> tuple[TestPlan, TestsetGenerationCheckpoint]:
    """The saved checkpoint of a resumed generation, else a new one that holds a new plan."""
    saved = await checkpoints.load(generation_input.generation_id)
    if saved is not None and saved.plan is not None:
        return saved.plan, saved
    progress(ProgressUpdate(step=GENERATION_STEP_PLANNING, done=0, total=SINGLE_STEP_TOTAL))
    plan, planning_usage = await _planned_test_mix(
        profile,
        generation_input.bundle,
        target_case_count,
        depth_profile=generation_input.depth_profile,
        language_model=language_model,
        settings=settings,
        call_gate=call_gate,
        event_listener=event_listener,
    )
    checkpoint = TestsetGenerationCheckpoint(
        generation_id=generation_input.generation_id, plan=plan, usage=planning_usage
    )
    await checkpoints.save(checkpoint)
    event_listener(
        GenerationEvent(
            kind=GenerationEventKind.PLAN_READY,
            at=datetime.now(UTC),
            case_count=sum(quota.count for quota in plan.quotas),
            query_type_count=len(plan.quotas),
        )
    )
    return plan, checkpoint


async def generate_testset(
    generation_input: GenerationInput,
    *,
    language_model: LanguageModel,
    settings: Settings,
    progress: ProgressListener,
    plan_listener: Callable[[TestPlan], None],
    checkpoints: TestsetGenerationCheckpoints,
    call_gate: CallGate,
    event_listener: GenerationEventListener,
    read_image: ImageReader,
) -> GenerationOutput:
    bundle = generation_input.bundle
    now = datetime.now(UTC)
    progress(
        ProgressUpdate(
            step=GENERATION_STEP_READING, done=SINGLE_STEP_TOTAL, total=SINGLE_STEP_TOTAL
        )
    )
    profile = await run_blocking(
        BlockingPool.FILES_AND_CPU,
        knowledge_base_profile,
        bundle,
        now=now,
        image_count=len(generation_input.images),
    )
    depth_profile = generation_input.depth_profile
    target_case_count = target_case_count_of(depth_profile, concept_count=profile.concept_count)
    if target_case_count == 0:
        raise EmptyKnowledgeBaseError(knowledge_base_id=bundle.knowledge_base_id)
    plan, checkpoint = await _planned_checkpoint(
        generation_input,
        profile,
        target_case_count,
        language_model=language_model,
        settings=settings,
        progress=progress,
        checkpoints=checkpoints,
        call_gate=call_gate,
        event_listener=event_listener,
    )
    plan_listener(plan)
    writer = CaseWriter(
        bundle=bundle,
        language_model=language_model,
        settings=settings,
        depth_profile=depth_profile,
        target_case_count=target_case_count,
        random_seed=generation_input.random_seed,
        now=now,
        progress=progress,
        checkpoints=checkpoints,
        checkpoint=checkpoint,
        call_gate=call_gate,
        event_listener=event_listener,
        images=generation_input.images,
        read_image=read_image,
    )
    await writer.write(plan.quotas)
    if not writer.kept:
        raise NoUsableCasesError(cases_dropped=writer.dropped)
    logger.info(
        "testset_cases_written",
        knowledge_base_id=bundle.knowledge_base_id,
        cases_kept=len(writer.kept),
        cases_dropped=writer.dropped,
    )
    return GenerationOutput(
        plan=plan,
        cases=tuple(writer.kept),
        cases_dropped=writer.dropped,
        usage=writer.usage,
        images_skipped_reason=writer.images_skipped_reason(plan.quotas),
    )

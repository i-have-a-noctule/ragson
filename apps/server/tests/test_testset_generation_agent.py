import random
from contextlib import nullcontext
from datetime import UTC, datetime
from typing import override

import pytest

from ragson_sdk.core.progress import ProgressUpdate, ignore_progress
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.knowledge.schemas import ConceptDoc, ConceptLink, KnowledgeBundle, TrustTier
from ragson_sdk.language_models.errors import LanguageModelRateLimitError
from ragson_sdk.language_models.schemas import CompletionResult, ToolCall
from ragson_sdk.testing.language_models import FAKE_USAGE, FakeLanguageModel
from ragson_server.agents.testset_generation.checkpoints import (
    InMemoryTestsetGenerationCheckpoints,
)
from ragson_server.agents.testset_generation.depth import DEPTH_PROFILES, DepthProfile
from ragson_server.agents.testset_generation.errors import NoUsableCasesError
from ragson_server.agents.testset_generation.evidence import (
    evidence_failure,
    with_fixed_unanswerable_answer,
)
from ragson_server.agents.testset_generation.pipeline import generate_testset
from ragson_server.agents.testset_generation.profiling import knowledge_base_profile
from ragson_server.agents.testset_generation.prompts import CaseWritingPrompt, TestPlanPrompt
from ragson_server.agents.testset_generation.quotas import normalised_quotas, supported_query_types
from ragson_server.agents.testset_generation.sampling import seed_key, seed_sets
from ragson_server.agents.testset_generation.schemas import (
    GENERATION_STEP_WRITING,
    UNANSWERABLE_EXPECTED_ANSWER,
    CaseWritingPromptRequest,
    EvidenceQuote,
    GeneratedCase,
    GenerationEvent,
    GenerationEventKind,
    GenerationInput,
    GenerationOutput,
    SeedSet,
    TestPlanPromptRequest,
    TestsetGenerationCheckpoint,
)
from ragson_server.infrastructure.app_database.schemas import (
    QueryType,
    QueryTypeQuota,
    TestPlan,
    TestsetDepth,
)
from tests.conftest import build_harness

GENERATION_ID = "generation-1"

NOW = datetime(2026, 10, 22, tzinfo=UTC)
LEAVE_PATH = "policies/leave.md"
TRAVEL_PATH = "policies/travel.md"
OLD_LEAVE_PATH = "policies/old-leave.md"
LAPTOPS_PATH = "it/laptops.md"
OUTPUT_TOOL = "final_result"
ALL_QUERY_TYPES = frozenset(QueryType)
QUICK_EXCLUDED_QUERY_TYPES = {
    QueryType.MULTI_HOP,
    QueryType.COMPARATIVE,
    QueryType.ABSTRACT,
    QueryType.TRUST_TRAP,
}


def every_query_type_profile(case_count: int) -> DepthProfile:
    return DEPTH_PROFILES[TestsetDepth.EXTENSIVE].model_copy(update={"case_count": case_count})


def concept(
    path: str,
    title: str,
    body: str,
    *,
    status: str = "stable",
    trust_tier: TrustTier = "human-reviewed",
    tags: tuple[str, ...] = (),
) -> ConceptDoc:
    return ConceptDoc(
        path=path,
        concept_type="concept",
        title=title,
        body=body,
        status=status,
        trust_tier=trust_tier,
        tags=tags,
        content_hash=path,
    )


def handbook_bundle(*, links: tuple[ConceptLink, ...] | None = None) -> KnowledgeBundle:
    return KnowledgeBundle(
        knowledge_base_id="handbook",
        concepts=(
            concept(
                LEAVE_PATH,
                "Leave",
                "Employees get **25 days** of paid leave per year.\n"
                "Request leave in the HR portal.",
                tags=("hr",),
            ),
            concept(
                TRAVEL_PATH,
                "Travel",
                "Book trips through the travel desk at least 14 days ahead.",
                tags=("hr",),
            ),
            concept(
                OLD_LEAVE_PATH,
                "Old leave",
                "Employees get 20 days of paid leave per year.",
                status="deprecated",
                tags=("hr",),
            ),
            concept(
                LAPTOPS_PATH,
                "Laptops",
                "Laptops are replaced every three years under asset code LAP-300.",
            ),
        ),
        links=(ConceptLink(source=LEAVE_PATH, target=TRAVEL_PATH),) if links is None else links,
    )


def case(
    query_type: QueryType,
    quotes: tuple[tuple[str, str], ...],
    *,
    paths: tuple[str, ...] | None = None,
) -> GeneratedCase:
    return GeneratedCase(
        query_type=query_type,
        question="How many days of paid leave do employees get?",
        expected_answer="25 days per year.",
        expected_source_paths=paths if paths is not None else tuple(path for path, _ in quotes),
        evidence=tuple(EvidenceQuote(concept_path=path, quote=quote) for path, quote in quotes),
    )


def test_profile_counts_folders_statuses_links_and_trust_traps():
    profile = knowledge_base_profile(handbook_bundle(), now=NOW)

    assert profile.concept_count == 4
    assert [(folder.path, folder.concept_count) for folder in profile.folders] == [
        ("it", 1),
        ("policies", 3),
    ]
    assert profile.statuses == {"stable": 3, "deprecated": 1}
    assert profile.link_count == 1
    assert profile.trust_trap_candidates == 1
    assert profile.largest_folder_size == 3
    assert profile.top_tags == ("hr",)


def test_unsupported_query_types_get_no_quota_and_unanswerable_keeps_ten_percent():
    profile = knowledge_base_profile(handbook_bundle(links=()), now=NOW)
    plan = TestPlan(
        summary="Mostly multi-hop.",
        quotas=(
            QueryTypeQuota(query_type=QueryType.MULTI_HOP, count=20),
            QueryTypeQuota(query_type=QueryType.SINGLE_HOP_FACT, count=6),
            QueryTypeQuota(query_type=QueryType.EXACT_TERM, count=3),
        ),
    )

    quotas = normalised_quotas(plan, profile, 30, ALL_QUERY_TYPES)

    counts = {quota.query_type: quota.count for quota in quotas}
    assert QueryType.MULTI_HOP not in supported_query_types(profile)
    assert QueryType.MULTI_HOP not in counts
    assert sum(counts.values()) == 30
    assert counts[QueryType.UNANSWERABLE] == 3
    assert counts == {
        QueryType.SINGLE_HOP_FACT: 18,
        QueryType.EXACT_TERM: 9,
        QueryType.UNANSWERABLE: 3,
    }


def test_an_empty_plan_is_split_evenly_over_the_supported_types():
    profile = knowledge_base_profile(handbook_bundle(), now=NOW)

    quotas = normalised_quotas(TestPlan(summary="", quotas=()), profile, 15, ALL_QUERY_TYPES)

    counts = {quota.query_type: quota.count for quota in quotas}
    assert sum(counts.values()) == 15
    assert counts[QueryType.UNANSWERABLE] == 2
    assert set(counts) == set(QueryType)
    assert max(counts.values()) - min(counts.values()) <= 1


def test_every_depth_keeps_the_baseline_and_unanswerable_query_types():
    for depth_profile in DEPTH_PROFILES.values():
        assert {QueryType.SINGLE_HOP_FACT, QueryType.UNANSWERABLE} <= depth_profile.query_types


def test_a_quick_depth_never_plans_the_harder_query_types():
    profile = knowledge_base_profile(handbook_bundle(), now=NOW)
    plan = TestPlan(
        summary="Mostly multi-hop.",
        quotas=(
            QueryTypeQuota(query_type=QueryType.MULTI_HOP, count=6),
            QueryTypeQuota(query_type=QueryType.TRUST_TRAP, count=2),
            QueryTypeQuota(query_type=QueryType.EXACT_TERM, count=2),
        ),
    )

    quotas = normalised_quotas(plan, profile, 10, DEPTH_PROFILES[TestsetDepth.QUICK].query_types)

    counts = {quota.query_type: quota.count for quota in quotas}
    assert not QUICK_EXCLUDED_QUERY_TYPES & set(counts)
    assert counts == {QueryType.EXACT_TERM: 9, QueryType.UNANSWERABLE: 1}


def _plan_request(depth: TestsetDepth) -> TestPlanPromptRequest:
    depth_profile = DEPTH_PROFILES[depth]
    return TestPlanPromptRequest(
        profile=knowledge_base_profile(handbook_bundle(), now=NOW),
        case_count=depth_profile.case_count,
        query_types=depth_profile.query_types,
    )


def _writing_request(depth: TestsetDepth) -> CaseWritingPromptRequest:
    depth_profile = DEPTH_PROFILES[depth]
    return CaseWritingPromptRequest(
        seed_sets=(SeedSet(query_type=QueryType.UNANSWERABLE, near_topics=("payroll",)),),
        concept_characters=100,
        personas=depth_profile.personas,
        styles=depth_profile.styles,
    )


def test_the_prompts_name_only_the_query_types_and_personas_of_the_depth():
    plan_data = TestPlanPrompt().data(_plan_request(TestsetDepth.QUICK))
    writing_data = CaseWritingPrompt().data(_writing_request(TestsetDepth.QUICK))

    allowed_line = next(
        line for line in plan_data.splitlines() if line.startswith("Allowed query types:")
    )
    assert "exact_term" in allowed_line
    assert not [
        query_type for query_type in QUICK_EXCLUDED_QUERY_TYPES if query_type.value in allowed_line
    ]
    assert "everyday user" in writing_data
    assert "new hire" not in writing_data


async def test_every_depth_shares_one_instruction_so_providers_can_cache_it():
    depths = list(TestsetDepth)
    plan_prompt = TestPlanPrompt()
    writing_prompt = CaseWritingPrompt()

    assert len({plan_prompt.instruction(_plan_request(depth)) for depth in depths}) == 1
    assert len({writing_prompt.instruction(_writing_request(depth)) for depth in depths}) == 1


def test_seed_sets_are_deterministic_and_multi_hop_seeds_are_linked():
    bundle = handbook_bundle()

    first = seed_sets(QueryType.SINGLE_HOP_FACT, 6, bundle, rng=random.Random(7), now=NOW)
    second = seed_sets(QueryType.SINGLE_HOP_FACT, 6, bundle, rng=random.Random(7), now=NOW)
    multi_hop = seed_sets(QueryType.MULTI_HOP, 2, bundle, rng=random.Random(7), now=NOW)
    trust_trap = seed_sets(QueryType.TRUST_TRAP, 1, bundle, rng=random.Random(7), now=NOW)
    unanswerable = seed_sets(QueryType.UNANSWERABLE, 1, bundle, rng=random.Random(7), now=NOW)

    assert first == second
    assert len(first) == 6
    assert {seed.concepts[0].path for seed in first[:4]} == {
        LEAVE_PATH,
        TRAVEL_PATH,
        OLD_LEAVE_PATH,
        LAPTOPS_PATH,
    }
    assert all(
        [concept.path for concept in seed.concepts] == [LEAVE_PATH, TRAVEL_PATH]
        for seed in multi_hop
    )
    assert trust_trap[0].concepts[0].path == OLD_LEAVE_PATH
    assert len(unanswerable[0].near_topics) == 3
    assert unanswerable[0].concepts == ()


def test_seed_sets_put_the_planned_focus_concepts_first():
    seeds = seed_sets(
        QueryType.SINGLE_HOP_FACT,
        2,
        handbook_bundle(),
        rng=random.Random(7),
        now=NOW,
        focus_paths=(LAPTOPS_PATH,),
    )

    assert seeds[0].concepts[0].path == LAPTOPS_PATH


def test_trust_traps_pair_each_outdated_concept_with_a_few_current_siblings():
    siblings = tuple(
        concept(f"policies/current-{position}.md", f"Current {position}", "Current text.")
        for position in range(20)
    )
    bundle = handbook_bundle().model_copy(
        update={"concepts": (*handbook_bundle().concepts, *siblings)}
    )

    traps = seed_sets(QueryType.TRUST_TRAP, 50, bundle, rng=random.Random(1), now=NOW)

    assert {seed.concepts[0].path for seed in traps} == {OLD_LEAVE_PATH}
    assert len({seed.concepts[1].path for seed in traps}) == 3


def ignore_event(event: GenerationEvent) -> None:
    del event


def ignore_plan(plan: TestPlan) -> None:
    return None


def failure_of(generated_case: GeneratedCase) -> str | None:
    return evidence_failure(
        generated_case,
        {concept.path: concept for concept in handbook_bundle().concepts},
        current_paths=frozenset({LEAVE_PATH, TRAVEL_PATH, LAPTOPS_PATH}),
    )


def test_evidence_check_matches_quotes_ignoring_case_whitespace_and_emphasis():
    quote = "employees get 25 DAYS of paid   leave per year. request leave"
    assert failure_of(case(QueryType.SINGLE_HOP_FACT, ((LEAVE_PATH, quote),))) is None
    assert "not found" in (
        failure_of(case(QueryType.SINGLE_HOP_FACT, ((LEAVE_PATH, "thirty days of paid leave"),)))
        or ""
    )
    assert "no evidence quote" in (
        failure_of(
            case(
                QueryType.SINGLE_HOP_FACT,
                ((LEAVE_PATH, quote),),
                paths=(LEAVE_PATH, TRAVEL_PATH),
            )
        )
        or ""
    )
    assert "unknown concept path" in (
        failure_of(case(QueryType.SINGLE_HOP_FACT, (("missing.md", quote),))) or ""
    )
    assert "two sources" in (failure_of(case(QueryType.MULTI_HOP, ((LEAVE_PATH, quote),))) or "")
    assert "current concept" in (
        failure_of(
            case(QueryType.TRUST_TRAP, ((OLD_LEAVE_PATH, "Employees get 20 days of paid leave"),))
        )
        or ""
    )
    cited_unanswerable = case(QueryType.UNANSWERABLE, ((LEAVE_PATH, quote),))
    assert failure_of(cited_unanswerable) == "an unanswerable case cites sources"
    clean_unanswerable = with_fixed_unanswerable_answer(case(QueryType.UNANSWERABLE, ()))
    assert failure_of(clean_unanswerable) is None
    assert clean_unanswerable.expected_answer == UNANSWERABLE_EXPECTED_ANSWER


def output_call(arguments: JsonObject) -> CompletionResult:
    return CompletionResult(
        content=None,
        tool_calls=(ToolCall(call_id="out", name=OUTPUT_TOOL, arguments=arguments),),
        usage=FAKE_USAGE,
    )


def written(*generated_cases: GeneratedCase) -> CompletionResult:
    return output_call(
        {"cases": [generated_case.model_dump(mode="json") for generated_case in generated_cases]}
    )


LEAVE_QUOTE = ((LEAVE_PATH, "Employees get 25 days of paid leave per year"),)
LAPTOP_QUOTE = ((LAPTOPS_PATH, "replaced every three years under asset code LAP-300"),)
TRAVEL_QUOTES = (
    *LEAVE_QUOTE,
    (TRAVEL_PATH, "Book trips through the travel desk"),
)


def scripted_generation_model() -> FakeLanguageModel:
    language_model = FakeLanguageModel()
    plan = TestPlan(
        summary="Facts, one multi-hop question and one refusal.",
        quotas=(
            QueryTypeQuota(query_type=QueryType.SINGLE_HOP_FACT, count=2, rationale="Baseline."),
            QueryTypeQuota(query_type=QueryType.MULTI_HOP, count=1, rationale="Graph."),
            QueryTypeQuota(query_type=QueryType.UNANSWERABLE, count=1, rationale="Refusal."),
        ),
    )
    language_model.tool_script = [
        output_call({"plan": plan.model_dump(mode="json")}),
        written(
            case(QueryType.SINGLE_HOP_FACT, LEAVE_QUOTE),
            case(QueryType.SINGLE_HOP_FACT, ((LEAVE_PATH, "Employees get 99 days off"),)),
        ),
        written(case(QueryType.MULTI_HOP, TRAVEL_QUOTES)),
        written(case(QueryType.UNANSWERABLE, ())),
        written(case(QueryType.SINGLE_HOP_FACT, LAPTOP_QUOTE)),
    ]
    return language_model


async def test_pipeline_plans_writes_drops_bad_evidence_and_tops_up(tmp_path):
    language_model = scripted_generation_model()
    settings = build_harness(tmp_path / "knowledge_bases").settings
    updates: list[ProgressUpdate] = []
    plans: list[TestPlan] = []
    events: list[GenerationEvent] = []

    output = await generate_testset(
        GenerationInput(
            generation_id=GENERATION_ID,
            bundle=handbook_bundle(),
            depth_profile=every_query_type_profile(4),
            random_seed=1,
        ),
        language_model=language_model,
        settings=settings,
        progress=updates.append,
        plan_listener=plans.append,
        checkpoints=InMemoryTestsetGenerationCheckpoints(),
        call_gate=nullcontext,
        event_listener=events.append,
    )

    assert [generated_case.query_type for generated_case in output.cases] == [
        QueryType.SINGLE_HOP_FACT,
        QueryType.MULTI_HOP,
        QueryType.UNANSWERABLE,
        QueryType.SINGLE_HOP_FACT,
    ]
    assert output.cases_dropped == 1
    assert output.cases[2].expected_answer == UNANSWERABLE_EXPECTED_ANSWER
    assert [(quota.query_type, quota.count) for quota in output.plan.quotas] == [
        (QueryType.SINGLE_HOP_FACT, 2),
        (QueryType.MULTI_HOP, 1),
        (QueryType.UNANSWERABLE, 1),
    ]
    assert output.usage.prompt_tokens == FAKE_USAGE.prompt_tokens * 5
    assert updates[-1] == ProgressUpdate(step=GENERATION_STEP_WRITING, done=4, total=4)
    assert plans == [output.plan]
    assert [event.kind for event in events] == [
        GenerationEventKind.PLAN_READY,
        *[GenerationEventKind.BATCH_WRITTEN] * 4,
    ]
    assert [(event.kept, event.dropped) for event in events[1:]] == [
        (1, 1),
        (1, 0),
        (1, 0),
        (1, 0),
    ]
    assert [request.prompt_name for request in language_model.requests] == [
        "testset.test_plan",
        *["testset.case_writing"] * 4,
    ]
    planner_tools = [tool.name for tool in language_model.requests[0].tools]
    assert planner_tools == ["list_concepts", "read_concept", "linked_concepts", OUTPUT_TOOL]


async def test_pipeline_fails_when_no_case_survives(tmp_path):
    language_model = FakeLanguageModel()
    language_model.tool_script = [
        output_call({"plan": {"summary": "", "quotas": []}}),
        *[
            written(case(QueryType.SINGLE_HOP_FACT, ((LEAVE_PATH, "nothing like the text"),)))
            for _ in range(20)
        ],
    ]
    settings = build_harness(tmp_path / "knowledge_bases").settings

    with pytest.raises(NoUsableCasesError):
        await generate_testset(
            GenerationInput(
                generation_id=GENERATION_ID,
                bundle=handbook_bundle().model_copy(
                    update={"concepts": handbook_bundle().concepts[:1], "links": ()}
                ),
                depth_profile=every_query_type_profile(1),
                random_seed=1,
            ),
            language_model=language_model,
            settings=settings,
            progress=ignore_progress,
            plan_listener=ignore_plan,
            checkpoints=InMemoryTestsetGenerationCheckpoints(),
            call_gate=nullcontext,
            event_listener=ignore_event,
        )


class RecordingCheckpoints(InMemoryTestsetGenerationCheckpoints):
    def __init__(self) -> None:
        super().__init__()
        self.saved: list[TestsetGenerationCheckpoint] = []

    @override
    async def save(self, checkpoint: TestsetGenerationCheckpoint) -> None:
        self.saved.append(checkpoint)
        await super().save(checkpoint)


async def generate_with(
    language_model: FakeLanguageModel, checkpoints: InMemoryTestsetGenerationCheckpoints, tmp_path
) -> GenerationOutput:
    return await generate_testset(
        GenerationInput(
            generation_id=GENERATION_ID,
            bundle=handbook_bundle(),
            depth_profile=every_query_type_profile(4),
            random_seed=1,
        ),
        language_model=language_model,
        settings=build_harness(tmp_path / "knowledge_bases").settings,
        progress=ignore_progress,
        plan_listener=ignore_plan,
        checkpoints=checkpoints,
        call_gate=nullcontext,
        event_listener=ignore_event,
    )


async def test_a_generation_saves_its_plan_then_one_checkpoint_per_batch(tmp_path):
    checkpoints = RecordingCheckpoints()

    output = await generate_with(scripted_generation_model(), checkpoints, tmp_path)

    plan_save, *batch_saves = checkpoints.saved
    assert plan_save.plan == output.plan
    assert plan_save.kept == ()
    assert len(batch_saves) == 4
    assert batch_saves[-1].kept == output.cases
    assert batch_saves[-1].usage == output.usage
    assert len(batch_saves[-1].done_seed_keys) == 5


async def test_a_resumed_generation_skips_the_plan_and_the_done_batches(tmp_path):
    checkpoints = InMemoryTestsetGenerationCheckpoints()
    first_run = await generate_with(scripted_generation_model(), checkpoints, tmp_path)
    language_model = FakeLanguageModel()

    resumed = await generate_with(language_model, checkpoints, tmp_path)

    assert language_model.requests == []
    assert resumed.cases == first_run.cases
    assert resumed.usage == first_run.usage


def test_a_checkpoint_reads_back_as_it_was_saved():
    checkpoint = TestsetGenerationCheckpoint(
        generation_id=GENERATION_ID,
        kept=(case(QueryType.SINGLE_HOP_FACT, LEAVE_QUOTE),),
        dropped=2,
        usage=FAKE_USAGE,
        done_seed_keys=("unanswerable:", "unanswerable:"),
        testset_id="saved",
    )

    assert TestsetGenerationCheckpoint.model_validate_json(checkpoint.model_dump_json()) == (
        checkpoint
    )


async def test_a_batch_refused_for_the_rate_limit_waits_and_is_written_again(tmp_path):
    language_model = scripted_generation_model()
    first_batch = 1
    language_model.tool_script[first_batch:first_batch] = [
        LanguageModelRateLimitError("slow down"),
        LanguageModelRateLimitError("slow down"),
    ]
    settings = build_harness(tmp_path / "knowledge_bases").settings.model_copy(
        update={"testset_generation_rate_limit_wait_seconds": (0.001, 0.001)}
    )

    output = await generate_testset(
        GenerationInput(
            generation_id=GENERATION_ID,
            bundle=handbook_bundle(),
            depth_profile=every_query_type_profile(4),
            random_seed=1,
        ),
        language_model=language_model,
        settings=settings,
        progress=ignore_progress,
        plan_listener=ignore_plan,
        checkpoints=InMemoryTestsetGenerationCheckpoints(),
        call_gate=nullcontext,
        event_listener=ignore_event,
    )

    assert len(output.cases) == 4
    assert output.cases_dropped == 1


async def test_a_planner_tool_call_reports_its_tool_and_concept_path(tmp_path):
    language_model = scripted_generation_model()
    read_leave = ToolCall(call_id="read", name="read_concept", arguments={"path": LEAVE_PATH})
    language_model.tool_script.insert(
        0, CompletionResult(content=None, tool_calls=(read_leave,), usage=FAKE_USAGE)
    )
    events: list[GenerationEvent] = []

    await generate_testset(
        GenerationInput(
            generation_id=GENERATION_ID,
            bundle=handbook_bundle(),
            depth_profile=every_query_type_profile(4),
            random_seed=1,
        ),
        language_model=language_model,
        settings=build_harness(tmp_path / "knowledge_bases").settings,
        progress=ignore_progress,
        plan_listener=ignore_plan,
        checkpoints=InMemoryTestsetGenerationCheckpoints(),
        call_gate=nullcontext,
        event_listener=events.append,
    )

    first_event = events[0]
    assert first_event.kind is GenerationEventKind.PLANNER_TOOL_CALL
    assert (first_event.tool_name, first_event.concept_path) == ("read_concept", LEAVE_PATH)


def test_a_seed_key_without_concepts_repeats_so_every_unanswerable_seed_counts():
    unanswerable = SeedSet(query_type=QueryType.UNANSWERABLE, near_topics=("parking",))

    assert seed_key(unanswerable) == seed_key(
        SeedSet(query_type=QueryType.UNANSWERABLE, near_topics=("canteen",))
    )


async def test_a_resume_skips_a_repeated_seed_only_as_often_as_it_was_written(tmp_path):
    checkpoints = InMemoryTestsetGenerationCheckpoints()
    first_run = await generate_with(scripted_generation_model(), checkpoints, tmp_path)
    saved = checkpoints.checkpoints_by_generation[GENERATION_ID]
    unanswerable_key = seed_key(SeedSet(query_type=QueryType.UNANSWERABLE))
    without_unanswerable = tuple(
        case for case in saved.kept if case.query_type is not QueryType.UNANSWERABLE
    )
    await checkpoints.save(
        saved.model_copy(
            update={
                "kept": without_unanswerable,
                "done_seed_keys": (*saved.done_seed_keys, unanswerable_key),
            }
        )
    )
    language_model = FakeLanguageModel()
    language_model.tool_script = [written(case(QueryType.UNANSWERABLE, ()))]

    resumed = await generate_with(language_model, checkpoints, tmp_path)

    assert len(language_model.requests) == 1
    assert len(resumed.cases) == len(first_run.cases)

import pytest
from pydantic import ValidationError

from ragson_sdk.core.schemas import MAXIMUM_QUESTION_CHARACTERS
from ragson_sdk.ingestion.schemas import IngestionRequest
from ragson_sdk.strategies.catalog import (
    ALL_STRATEGY_REQUIREMENTS,
    STRATEGY_CLASSES,
    available_strategies,
    strategy_catalog,
    unmet_requirements,
)
from ragson_sdk.strategies.pipeline import BM25_WORD_SPLIT_LIMIT
from ragson_sdk.strategies.schemas import (
    STRATEGY_PARAMETER_MODELS,
    HybridBM25Parameters,
    RAGQuery,
    RAGResult,
    SimpleParameters,
    StrategyParameterSet,
    StrategyRequirement,
)
from ragson_sdk.testing.language_models import RELEVANT_VERDICT_COUNT
from ragson_sdk.testing.tracing import RecordingTracingRuntime
from ragson_server.application.strategies.builders import registry as strategy_registry
from ragson_server.application.strategies.builders.registry import (
    STRATEGY_BUILDERS,
    ensure_registries_agree,
)
from ragson_server.application.strategies.errors import StrategyRegistriesDisagreeError
from ragson_server.application.strategies.unavailable_reasons import (
    REQUIREMENT_UNAVAILABLE_REASONS,
    unavailable_reason,
)
from ragson_server.application.testsets.schemas import TestsetCaseDraft
from tests.conftest import (
    DEMO_KNOWLEDGE_BASE_ID,
    build_harness,
    build_ingested_harness,
    run_to_completion,
    write_demo_bundle,
)
from tests.test_api_e2e import (
    contender,
    demo_experiment_request,
    make_experiment_client,
    wait_for_experiment,
)
from tests.test_rag_strategies_integration import run_strategy, trace_steps_by_name

LATENCY_TOLERANCE_MS = 1.0


@pytest.fixture
def ingested_harness(tmp_path):
    harness, _pipeline = build_ingested_harness(tmp_path)
    return harness


def assert_breakdown_fits_total(result: RAGResult) -> None:
    assert all(milliseconds >= 0 for milliseconds in result.latency_breakdown.values())
    assert sum(result.latency_breakdown.values()) <= result.latency_ms + LATENCY_TOLERANCE_MS


def test_candidate_pool_smaller_than_answer_is_rejected():
    with pytest.raises(ValidationError, match="retriever_candidate_count"):
        HybridBM25Parameters(top_k=10, retriever_candidate_count=5)


def test_two_weightless_rankings_are_rejected():
    with pytest.raises(ValidationError, match="semantic or the lexical ranking"):
        HybridBM25Parameters(semantic_fusion_weight=0, lexical_fusion_weight=0)


def test_three_weightless_lexical_columns_are_rejected():
    with pytest.raises(ValidationError, match="BM25 weight above 0"):
        HybridBM25Parameters(
            lexical_text_weight=0, lexical_heading_weight=0, lexical_title_weight=0
        )


def test_one_weighted_lexical_column_keeps_bm25_on():
    parameters = HybridBM25Parameters(lexical_text_weight=0, lexical_heading_weight=0)

    assert parameters.lexical_column_weights.title > 0


def test_a_question_over_the_cap_is_rejected():
    with pytest.raises(ValidationError, match="query"):
        RAGQuery(
            query="a" * (MAXIMUM_QUESTION_CHARACTERS + 1),
            strategy="simple",
            knowledge_base_ids=("demo",),
        )
    with pytest.raises(ValidationError, match="question"):
        TestsetCaseDraft(question="a" * (MAXIMUM_QUESTION_CHARACTERS + 1), expected_answer="b")


def test_every_bm25_strategy_states_the_word_split_limit():
    descriptions = {
        catalog.strategy: catalog.description
        for catalog in strategy_catalog(
            satisfied_requirements=ALL_STRATEGY_REQUIREMENTS,
            requirement_reasons=REQUIREMENT_UNAVAILABLE_REASONS,
        )
    }

    for strategy in ("hybrid_bm25", "hybrid_bm25_rerank", "evidence_judge"):
        assert BM25_WORD_SPLIT_LIMIT in descriptions[strategy]


def test_only_the_hybrid_strategies_stage_the_fusion_weights():
    fusion_weight_names = {"semantic_fusion_weight", "lexical_fusion_weight"}
    strategies_with_weights = {
        catalog.strategy
        for catalog in strategy_catalog(
            satisfied_requirements=ALL_STRATEGY_REQUIREMENTS,
            requirement_reasons=REQUIREMENT_UNAVAILABLE_REASONS,
        )
        for column in catalog.pipeline
        for stage in column
        if stage.id == "fusion" and fusion_weight_names <= set(stage.parameter_names)
    }

    assert strategies_with_weights == {"hybrid_bm25", "hybrid_bm25_rerank", "evidence_judge"}


def test_partial_overrides_keep_research_defaults_for_the_rest():
    parameter_set = StrategyParameterSet.model_validate({"hybrid_bm25": {"top_k": 8}})

    assert parameter_set.parameters_of("hybrid_bm25") == HybridBM25Parameters(top_k=8)
    assert parameter_set.parameters_of("simple") == StrategyParameterSet().parameters_of("simple")


async def test_a_stored_parameter_set_reads_back_with_every_strategy():
    stored = StrategyParameterSet.model_validate({"simple": {"top_k": 3}}).model_dump(mode="json")

    assert list(stored) == list(STRATEGY_PARAMETER_MODELS)
    assert StrategyParameterSet.model_validate(stored).parameters_of("simple") == SimpleParameters(
        top_k=3
    )


def test_an_unknown_parameter_names_its_strategy():
    with pytest.raises(ValidationError) as raised:
        StrategyParameterSet.model_validate({"simple": {"unknown_setting": 1}})

    assert raised.value.errors()[0]["loc"] == ("simple", "unknown_setting")


async def test_catalog_describes_every_strategy_with_defaults_and_sources():
    catalogs = {
        catalog.strategy: catalog
        for catalog in strategy_catalog(
            satisfied_requirements=ALL_STRATEGY_REQUIREMENTS,
            requirement_reasons=REQUIREMENT_UNAVAILABLE_REASONS,
        )
    }

    assert list(catalogs) == list(STRATEGY_CLASSES)
    assert sorted(catalogs) == available_strategies()
    defaults = StrategyParameterSet()
    for strategy, catalog in catalogs.items():
        strategy_defaults = defaults.parameters_of(strategy).model_dump()
        assert {spec.name: spec.default for spec in catalog.parameters} == strategy_defaults
        assert all(spec.sources and spec.recommended_range for spec in catalog.parameters)


async def test_simple_breakdown_separates_embedding_search_and_generation(ingested_harness):
    result = await run_strategy(ingested_harness, "simple")

    assert set(result.latency_breakdown) == {
        "query_embedding",
        "vector_search",
        "answer_generation",
    }
    assert_breakdown_fits_total(result)


async def test_hybrid_breakdown_adds_lexical_search_and_fusion(ingested_harness):
    result = await run_strategy(ingested_harness, "hybrid_bm25")

    assert set(result.latency_breakdown) >= {
        "query_embedding",
        "vector_search",
        "lexical_search",
        "candidate_ranking",
        "answer_generation",
    }
    assert_breakdown_fits_total(result)


async def test_graph_breakdown_names_the_traversal_and_the_concept_fetch(ingested_harness):
    result = await run_strategy(ingested_harness, "knowledge_graph")

    assert {"graph_traversal", "document_fetch"} <= set(result.latency_breakdown)
    assert "candidate_ranking" not in result.latency_breakdown
    assert_breakdown_fits_total(result)


async def test_llm_stages_are_attributed_to_their_purpose(ingested_harness):
    reranked = await run_strategy(ingested_harness, "hybrid_bm25_rerank")
    agentic = await run_strategy(ingested_harness, "agentic")

    assert "reranking" in reranked.latency_breakdown
    assert {"agent_reasoning", "answer_generation"} <= set(agentic.latency_breakdown)
    for result in (reranked, agentic):
        assert_breakdown_fits_total(result)


async def test_evidence_judge_keeps_irrelevant_passages_only_when_asked(ingested_harness):
    dropping = await run_strategy(ingested_harness, "evidence_judge")
    keeping = await run_strategy(
        ingested_harness,
        "evidence_judge",
        parameters={"evidence_judge": {"drop_irrelevant_passages": False}},
    )

    dropping_verdicts = [chunk.signals.evidence_verdict for chunk in dropping.chunks]
    keeping_verdicts = [chunk.signals.evidence_verdict for chunk in keeping.chunks]
    assert dropping_verdicts == ["relevant"] * RELEVANT_VERDICT_COUNT
    assert "irrelevant" in keeping_verdicts
    dropping_steps = trace_steps_by_name(dropping)
    dropped_by_judge = dropping_steps["rerank.evidence_judge"].detail["dropped_irrelevant"]
    assert dropped_by_judge > 0
    assert dropping_steps["select.context"].detail["selectors"] == [
        {
            "selector": "judged_relevance",
            "kept": RELEVANT_VERDICT_COUNT,
            "dropped": dropped_by_judge,
        }
    ]
    assert "select.context" not in trace_steps_by_name(keeping)


async def test_knowledge_graph_without_hops_returns_only_seeds(ingested_harness):
    result = await run_strategy(
        ingested_harness,
        "knowledge_graph",
        parameters={"knowledge_graph": {"max_hops": 0, "seed_chunk_count": 1}},
    )

    assert {chunk.signals.graph_hops for chunk in result.chunks} == {0}
    assert trace_steps_by_name(result)["graph.expand"].detail["max_hops"] == 0


def test_api_exposes_catalog_and_rejects_removed_top_level_options(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        catalog_response = client.get("/rag/strategies/parameters")
        client.post("/knowledge-bases/demo_kb/ingest")
        stale_response = client.post("/experiments", json=demo_experiment_request(top_k=3))
        stale_contender_response = client.post(
            "/experiments", json=demo_experiment_request(contenders=[contender("simple", top_k=3)])
        )
        submit_response = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[contender("simple", parameters={"simple": {"top_k": 1}})]
            ),
        )
        experiment = wait_for_experiment(client, submit_response.json()["experiment_id"])

    assert catalog_response.status_code == 200
    assert len(catalog_response.json()) == len(available_strategies())
    assert stale_response.status_code == 422
    assert stale_contender_response.status_code == 422
    [run] = experiment["cases"][0]["runs"]
    assert len(run["result"]["chunks"]) == 1
    assert "answer_generation" in run["result"]["latency_breakdown"]


def test_strategy_requirements_drive_availability():
    graph_only = frozenset({StrategyRequirement.GRAPH_STORE})

    assert unmet_requirements("simple", satisfied_requirements=graph_only) == frozenset()
    assert unmet_requirements("agentic", satisfied_requirements=graph_only) == frozenset()
    assert unmet_requirements("knowledge_graph", satisfied_requirements=graph_only) == frozenset()
    assert unmet_requirements("hybrid_bm25_rerank", satisfied_requirements=graph_only) == frozenset(
        {StrategyRequirement.RERANKER}
    )
    assert (
        unavailable_reason("hybrid_bm25_rerank", satisfied_requirements=graph_only)
        == (REQUIREMENT_UNAVAILABLE_REASONS[StrategyRequirement.RERANKER])
    )
    assert (
        unavailable_reason("evidence_judge", satisfied_requirements=graph_only)
        == (REQUIREMENT_UNAVAILABLE_REASONS[StrategyRequirement.EVIDENCE_JUDGE])
    )
    assert unavailable_reason("simple", satisfied_requirements=frozenset()) is None


def test_every_staged_parameter_belongs_to_its_strategy():
    for catalog in strategy_catalog(
        satisfied_requirements=ALL_STRATEGY_REQUIREMENTS,
        requirement_reasons=REQUIREMENT_UNAVAILABLE_REASONS,
    ):
        parameter_names = {spec.name for spec in catalog.parameters}
        staged_names = {
            name
            for column in catalog.pipeline
            for stage in column
            for name in stage.parameter_names
        }
        assert staged_names <= parameter_names, catalog.strategy
        assert catalog.label and catalog.short_label and catalog.description


async def test_the_strategy_registries_name_the_same_strategies():
    ensure_registries_agree()

    assert list(STRATEGY_BUILDERS) == list(STRATEGY_CLASSES)


def test_a_strategy_without_a_builder_stops_the_server(monkeypatch):
    partial_builders = {
        strategy: builder
        for strategy, builder in STRATEGY_BUILDERS.items()
        if strategy != "agentic"
    }
    monkeypatch.setattr(strategy_registry, "STRATEGY_BUILDERS", partial_builders)

    with pytest.raises(StrategyRegistriesDisagreeError, match="strategy builders miss agentic"):
        strategy_registry.ensure_registries_agree()


async def test_the_answer_style_reaches_the_answer_prompt(ingested_harness):
    result = await run_strategy(
        ingested_harness, "simple", parameters={"simple": {"answer_generator": "cite_first"}}
    )

    assert result.answer
    assert "answer.synthesize" in trace_steps_by_name(result)
    assert ingested_harness.language_model.requests[-1].prompt_name == "answer.cite_first"


async def test_the_fusion_method_names_the_fusion_step(ingested_harness):
    result = await run_strategy(
        ingested_harness,
        "hybrid_bm25",
        parameters={"hybrid_bm25": {"rank_fusion": "relative_score_fusion"}},
    )

    fusion_step = trace_steps_by_name(result)["fuse.relative_score_fusion"]
    assert "smoothing_constant" not in fusion_step.detail
    assert all(0.0 <= chunk.score <= 1.0 for chunk in result.chunks)


async def test_the_fusion_weights_reach_the_fusion_step(ingested_harness):
    default_run = await run_strategy(ingested_harness, "hybrid_bm25")
    weighted_run = await run_strategy(
        ingested_harness,
        "hybrid_bm25",
        parameters={"hybrid_bm25": {"semantic_fusion_weight": 2, "lexical_fusion_weight": 1}},
    )

    default_step = trace_steps_by_name(default_run)["fuse.reciprocal_rank_fusion"]
    weighted_step = trace_steps_by_name(weighted_run)["fuse.reciprocal_rank_fusion"]
    assert default_step.detail["weights"] == {"vector": 1.0, "bm25": 1.0}
    assert weighted_step.detail["weights"] == {"vector": 2.0, "bm25": 1.0}
    assert all(0.0 <= chunk.score <= 1.0 for chunk in weighted_run.chunks)


async def test_the_agent_search_runs_with_the_hybrid_settings_of_the_contender(tmp_path):
    tracing = RecordingTracingRuntime()
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path, tracing=tracing)
    run_to_completion(
        harness.pipeline().ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID))
    )

    await run_strategy(
        harness,
        "agentic",
        parameters={"agentic": {"retriever_candidate_count": 7, "lexical_fusion_weight": 0}},
    )

    list_depths = {
        observation.metadata["component"]: observation.metadata["top_k"]
        for observation in tracing.observations
        if observation.metadata.get("component") in {"vector", "bm25"}
    }
    assert list_depths == {"vector": 7, "bm25": 7}


async def test_a_minimum_passage_score_filters_before_the_answer(ingested_harness):
    default_run = await run_strategy(ingested_harness, "simple")
    strict_run = await run_strategy(
        ingested_harness, "simple", parameters={"simple": {"minimum_passage_score": 0.9}}
    )

    assert "select.context" not in trace_steps_by_name(default_run)
    selection_step = trace_steps_by_name(strict_run)["select.context"]
    assert selection_step.detail["selectors"][0]["selector"] == "minimum_score"
    assert all(chunk.score >= 0.9 for chunk in strict_run.chunks)
    assert strict_run.answer


def test_parameters_of_the_retired_multi_query_are_dropped_on_read():
    parameter_set = StrategyParameterSet.model_validate(
        {"simple": {"top_k": 3}, "multi_query": {"variant_count": 4}}
    )

    assert "multi_query" not in parameter_set.model_dump()
    assert parameter_set.parameters_of("simple") == SimpleParameters(top_k=3)


async def test_retired_bm25_parameters_are_dropped_on_read(ingested_harness):
    result = await run_strategy(
        ingested_harness,
        "hybrid_bm25",
        parameters={
            "hybrid_bm25": {
                "lexical_scorer": "bm25_plus",
                "bm25_term_frequency_saturation": 1.5,
                "bm25_length_normalization": 0.5,
                "lexical_heading_weight": 2.0,
            }
        },
    )

    assert trace_steps_by_name(result)["retrieve.bm25"].detail["retrieved"] > 0

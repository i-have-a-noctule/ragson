import pytest
from pydantic import ValidationError

from rag_sdk.strategies.catalog import (
    ALL_STRATEGY_REQUIREMENTS,
    REQUIREMENT_UNAVAILABLE_REASONS,
    STRATEGY_CLASSES,
    available_strategies,
    strategy_catalog,
    unavailable_reason,
    unmet_requirements,
)
from rag_sdk.strategies.schemas import (
    STRATEGY_PARAMETER_MODELS,
    HybridBM25Parameters,
    RAGResult,
    SimpleParameters,
    StrategyParameterSet,
    StrategyRequirement,
)
from rag_sdk.testing.language_models import FAKE_VARIANT_TEXTS, RELEVANT_VERDICT_COUNT
from rag_server.application.strategies.builders import registry as strategy_registry
from rag_server.application.strategies.builders.registry import (
    STRATEGY_BUILDERS,
    ensure_registries_agree,
)
from rag_server.application.strategies.errors import StrategyRegistriesDisagreeError
from tests.conftest import build_ingested_harness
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


def test_only_the_hybrid_strategies_stage_the_fusion_weights():
    fusion_weight_names = {"semantic_fusion_weight", "lexical_fusion_weight"}
    strategies_with_weights = {
        catalog.strategy
        for catalog in strategy_catalog(satisfied_requirements=ALL_STRATEGY_REQUIREMENTS)
        for column in catalog.pipeline
        for stage in column
        if stage.id == "fusion" and fusion_weight_names <= set(stage.parameter_names)
    }

    assert strategies_with_weights == {"hybrid_bm25", "hybrid_bm25_rerank", "evidence_judge"}


def test_partial_overrides_keep_research_defaults_for_the_rest():
    parameter_set = StrategyParameterSet.model_validate({"hybrid_bm25": {"top_k": 8}})

    assert parameter_set.parameters_of("hybrid_bm25") == HybridBM25Parameters(top_k=8)
    assert parameter_set.parameters_of("simple") == StrategyParameterSet().parameters_of("simple")


def test_a_stored_parameter_set_reads_back_with_every_strategy():
    stored = StrategyParameterSet.model_validate({"simple": {"top_k": 3}}).model_dump(mode="json")

    assert list(stored) == list(STRATEGY_PARAMETER_MODELS)
    assert StrategyParameterSet.model_validate(stored).parameters_of("simple") == SimpleParameters(
        top_k=3
    )


def test_an_unknown_parameter_names_its_strategy():
    with pytest.raises(ValidationError) as raised:
        StrategyParameterSet.model_validate({"simple": {"unknown_setting": 1}})

    assert raised.value.errors()[0]["loc"] == ("simple", "unknown_setting")


def test_catalog_describes_every_strategy_with_defaults_and_sources():
    catalogs = {
        catalog.strategy: catalog
        for catalog in strategy_catalog(satisfied_requirements=ALL_STRATEGY_REQUIREMENTS)
    }

    assert list(catalogs) == list(STRATEGY_CLASSES)
    assert sorted(catalogs) == available_strategies()
    defaults = StrategyParameterSet()
    for strategy, catalog in catalogs.items():
        strategy_defaults = defaults.parameters_of(strategy).model_dump()
        assert {spec.name: spec.default for spec in catalog.parameters} == strategy_defaults
        assert all(spec.sources and spec.recommended_range for spec in catalog.parameters)


def test_simple_breakdown_separates_embedding_search_and_generation(ingested_harness):
    result = run_strategy(ingested_harness, "simple")

    assert set(result.latency_breakdown) == {
        "query_embedding",
        "vector_search",
        "answer_generation",
    }
    assert_breakdown_fits_total(result)


def test_hybrid_breakdown_adds_lexical_search_and_fusion(ingested_harness):
    result = run_strategy(ingested_harness, "hybrid_bm25")

    assert set(result.latency_breakdown) >= {
        "query_embedding",
        "vector_search",
        "lexical_search",
        "candidate_ranking",
        "answer_generation",
    }
    assert_breakdown_fits_total(result)


def test_llm_stages_are_attributed_to_their_purpose(ingested_harness):
    reranked = run_strategy(ingested_harness, "hybrid_bm25_rerank")
    rewritten = run_strategy(ingested_harness, "multi_query")
    agentic = run_strategy(ingested_harness, "agentic")

    assert "reranking" in reranked.latency_breakdown
    assert "query_rewriting" in rewritten.latency_breakdown
    assert {"agent_reasoning", "answer_generation"} <= set(agentic.latency_breakdown)
    for result in (reranked, rewritten, agentic):
        assert_breakdown_fits_total(result)


def test_evidence_judge_keeps_irrelevant_passages_only_when_asked(ingested_harness):
    dropping = run_strategy(ingested_harness, "evidence_judge")
    keeping = run_strategy(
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


def test_knowledge_graph_without_hops_returns_only_seeds(ingested_harness):
    result = run_strategy(
        ingested_harness,
        "knowledge_graph",
        parameters={"knowledge_graph": {"max_hops": 0, "seed_chunk_count": 1}},
    )

    assert {chunk.signals.graph_hops for chunk in result.chunks} == {0}
    assert trace_steps_by_name(result)["graph.expand"].detail["max_hops"] == 0


def test_multi_query_can_search_only_the_variants(ingested_harness):
    result = run_strategy(
        ingested_harness,
        "multi_query",
        parameters={"multi_query": {"include_original_query": False}},
    )

    searched_queries = [
        step.detail["query"] for step in result.trace if step.step.startswith("retrieve.vector:")
    ]
    assert searched_queries == FAKE_VARIANT_TEXTS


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
    for catalog in strategy_catalog(satisfied_requirements=ALL_STRATEGY_REQUIREMENTS):
        parameter_names = {spec.name for spec in catalog.parameters}
        staged_names = {
            name
            for column in catalog.pipeline
            for stage in column
            for name in stage.parameter_names
        }
        assert staged_names <= parameter_names, catalog.strategy
        assert catalog.label and catalog.short_label and catalog.description


def test_the_strategy_registries_name_the_same_strategies():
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


def test_the_answer_style_reaches_the_answer_prompt(ingested_harness):
    result = run_strategy(
        ingested_harness, "simple", parameters={"simple": {"answer_generator": "cite_first"}}
    )

    assert result.answer
    assert "answer.synthesize" in trace_steps_by_name(result)
    assert ingested_harness.language_model.requests[-1].prompt_name == "answer.cite_first"


def test_the_fusion_method_names_the_fusion_step(ingested_harness):
    result = run_strategy(
        ingested_harness,
        "hybrid_bm25",
        parameters={"hybrid_bm25": {"rank_fusion": "relative_score_fusion"}},
    )

    fusion_step = trace_steps_by_name(result)["fuse.relative_score_fusion"]
    assert "smoothing_constant" not in fusion_step.detail
    assert all(0.0 <= chunk.score <= 1.0 for chunk in result.chunks)


def test_the_fusion_weights_reach_the_fusion_step(ingested_harness):
    default_run = run_strategy(ingested_harness, "hybrid_bm25")
    weighted_run = run_strategy(
        ingested_harness,
        "hybrid_bm25",
        parameters={"hybrid_bm25": {"semantic_fusion_weight": 2, "lexical_fusion_weight": 1}},
    )

    default_step = trace_steps_by_name(default_run)["fuse.reciprocal_rank_fusion"]
    weighted_step = trace_steps_by_name(weighted_run)["fuse.reciprocal_rank_fusion"]
    assert default_step.detail["weights"] == {"vector": 1.0, "bm25": 1.0}
    assert weighted_step.detail["weights"] == {"vector": 2.0, "bm25": 1.0}
    assert all(0.0 <= chunk.score <= 1.0 for chunk in weighted_run.chunks)


def test_a_minimum_passage_score_filters_before_the_answer(ingested_harness):
    default_run = run_strategy(ingested_harness, "simple")
    strict_run = run_strategy(
        ingested_harness, "simple", parameters={"simple": {"minimum_passage_score": 0.9}}
    )

    assert "select.context" not in trace_steps_by_name(default_run)
    selection_step = trace_steps_by_name(strict_run)["select.context"]
    assert selection_step.detail["selectors"][0]["selector"] == "minimum_score"
    assert all(chunk.score >= 0.9 for chunk in strict_run.chunks)
    assert strict_run.answer


def test_hyde_searches_with_one_hypothetical_answer(ingested_harness):
    result = run_strategy(
        ingested_harness,
        "multi_query",
        parameters={"multi_query": {"query_transformer": "hypothetical_answer"}},
    )

    variants_step = trace_steps_by_name(result)["llm.variants"]
    assert variants_step.detail["transformer"] == "hypothetical_answer"
    assert variants_step.detail["generated"] == 1
    searched = [step for step in result.trace if step.step.startswith("retrieve.vector:")]
    assert len(searched) == 2


def test_retired_bm25_parameters_are_dropped_on_read(ingested_harness):
    result = run_strategy(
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

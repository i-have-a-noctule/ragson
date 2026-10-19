import pytest
from pydantic import ValidationError

from rag_sdk.strategies.catalog import (
    ALL_STRATEGY_REQUIREMENTS,
    REQUIREMENT_UNAVAILABLE_REASONS,
    available_strategies,
    parameters_for,
    unavailable_reason,
    unmet_requirements,
)
from rag_sdk.strategies.schemas import (
    HybridBM25Parameters,
    RAGResult,
    StrategyParameterSet,
    StrategyRequirement,
)
from rag_sdk.testing.language_models import FAKE_VARIANT_TEXTS, RELEVANT_VERDICT_COUNT
from rag_server.application.execution.service import describe_strategy_parameters
from tests.conftest import build_ingested_harness, write_demo_bundle
from tests.test_api_e2e import make_client, wait_for_job_completion
from tests.test_rag_strategies_integration import DEMO_QUERY, run_strategy, trace_steps_by_name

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


def test_partial_overrides_keep_research_defaults_for_the_rest():
    parameter_set = StrategyParameterSet.model_validate({"hybrid_bm25": {"top_k": 8}})

    assert parameter_set.hybrid_bm25.top_k == 8
    assert parameter_set.hybrid_bm25.rank_fusion_smoothing_constant == 60
    assert parameter_set.simple == StrategyParameterSet().simple


def test_catalog_describes_every_strategy_with_defaults_and_sources():
    catalogs = {
        catalog.strategy: catalog
        for catalog in describe_strategy_parameters(
            satisfied_requirements=ALL_STRATEGY_REQUIREMENTS
        )
    }

    assert sorted(catalogs) == available_strategies()
    defaults = StrategyParameterSet()
    for strategy, catalog in catalogs.items():
        strategy_defaults = parameters_for(defaults, strategy).model_dump()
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


def test_hybrid_breakdown_adds_lexical_scoring_and_fusion(ingested_harness):
    result = run_strategy(ingested_harness, "hybrid_bm25")

    assert set(result.latency_breakdown) >= {
        "query_embedding",
        "vector_search",
        "document_fetch",
        "lexical_scoring",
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
    assert trace_steps_by_name(dropping)["rerank.evidence_judge"].detail["dropped_irrelevant"] > 0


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
    write_demo_bundle(tmp_path / "demo_kb")
    client, _ = make_client(tmp_path)
    with client:
        catalog_response = client.get("/rag/strategies/parameters")
        client.post("/knowledge-bases/demo_kb/ingest")
        stale_response = client.post(
            "/rag/batch",
            json={
                "query": DEMO_QUERY,
                "knowledge_base_ids": ["demo_kb"],
                "strategies": ["simple"],
                "top_k": 3,
            },
        )
        submit_response = client.post(
            "/rag/batch",
            json={
                "query": DEMO_QUERY,
                "knowledge_base_ids": ["demo_kb"],
                "strategies": ["simple"],
                "parameters": {"simple": {"top_k": 1}},
            },
        )
        job = wait_for_job_completion(client, submit_response.json()["job_id"])

    assert catalog_response.status_code == 200
    assert len(catalog_response.json()) == len(available_strategies())
    assert stale_response.status_code == 422
    [run] = job["runs"]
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

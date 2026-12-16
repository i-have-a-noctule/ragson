"""Integration tests: real execution of every RAG strategy over an ingested KB.

Each test ingests the demo bundle through the real IngestionPipeline, then runs a
strategy end to end via `execute_query` — retrievers, rerankers, fusion, answer
synthesis and trace accounting all execute unmocked; only external boundaries
(LLM, vector store, graph store) are the deterministic fakes from conftest.
"""

import pytest

from ragson_sdk.language_models.schemas import CompletionResult, ToolCall
from ragson_sdk.strategies.schemas import RAGQuery, RAGResult, StrategyName, StrategyParameterSet
from ragson_sdk.testing.language_models import (
    FAKE_ANSWER,
    FAKE_USAGE,
    RELEVANT_VERDICT_COUNT,
)
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, TestHarness, build_ingested_harness

DEMO_QUERY = "¿Cómo funciona la búsqueda híbrida?"
AGENTIC_SEARCH_QUERY = "búsqueda híbrida"


@pytest.fixture
def ingested_harness(tmp_path) -> TestHarness:
    harness, _pipeline = build_ingested_harness(tmp_path)
    return harness


async def run_strategy(
    harness: TestHarness,
    strategy_name: StrategyName,
    parameters: dict[str, dict[str, object]] | None = None,
) -> RAGResult:
    """Execute one strategy through the service entry point with a clean chat state.

    The agentic strategy needs a scripted first tool call so the agent loop
    exercises real tool execution before answering.
    """
    harness.language_model.calls.clear()
    if strategy_name == "agentic":
        harness.language_model.tool_script = [
            CompletionResult(
                content="Necesito buscar evidencia.",
                tool_calls=(
                    ToolCall(
                        call_id="call_search_1",
                        name="search",
                        arguments={"query": AGENTIC_SEARCH_QUERY, "top_k": 3},
                    ),
                ),
                usage=FAKE_USAGE,
            )
        ]
    query = RAGQuery(
        query=DEMO_QUERY,
        strategy=strategy_name,
        knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,),
        parameters=StrategyParameterSet.model_validate(parameters or {}),
    )
    return await harness.execute(query)


def trace_steps_by_name(result: RAGResult):
    return {step.step: step for step in result.trace}


def assert_common_result_contract(result: RAGResult, strategy_name: StrategyName) -> None:
    assert result.strategy == strategy_name
    assert result.query == DEMO_QUERY
    assert result.knowledge_base_ids == (DEMO_KNOWLEDGE_BASE_ID,)
    assert result.answer
    assert result.chunks, "every strategy should retrieve at least one chunk"
    assert result.latency_ms >= 0
    assert result.model == "fake-chat"
    assert result.token_usage.model_calls >= 1
    assert result.token_usage.prompt_tokens > 0
    assert result.token_usage.completion_tokens > 0
    assert result.trace, "every strategy should record trace steps"
    for step in result.trace:
        assert step.latency_ms >= 0
        assert isinstance(step.detail, dict)
    assert all(0.0 <= chunk.score <= 1.0 for chunk in result.chunks)


def assert_answer_cites_first_passage(result: RAGResult) -> None:
    # FakeLanguageModel echoes the first concept path cited in the answer prompt.
    assert result.answer.startswith("Respuesta basada en concepts/")


async def test_simple_strategy_retrieves_by_vector_and_synthesizes_answer(ingested_harness):
    result = await run_strategy(ingested_harness, "simple")

    assert_common_result_contract(result, "simple")
    assert_answer_cites_first_passage(result)
    steps = trace_steps_by_name(result)
    assert set(steps) == {"retrieve.vector", "answer.synthesize"}
    assert steps["retrieve.vector"].detail["retrieved"] == len(result.chunks)
    assert result.token_usage.model_calls == 1


async def test_hybrid_bm25_strategy_fuses_vector_and_bm25_ranked_lists(ingested_harness):
    result = await run_strategy(ingested_harness, "hybrid_bm25")

    assert_common_result_contract(result, "hybrid_bm25")
    assert_answer_cites_first_passage(result)
    steps = trace_steps_by_name(result)
    assert set(steps) == {
        "retrieve.vector",
        "retrieve.bm25",
        "fuse.reciprocal_rank_fusion",
        "answer.synthesize",
    }
    # Each retriever's ranked list is exposed so the UI can show how fusion combined them.
    for retriever_step in ("retrieve.vector", "retrieve.bm25"):
        detail = steps[retriever_step].detail
        assert len(detail["chunks"]) == detail["retrieved"]
    fused_ids = {chunk.chunk_id for chunk in result.chunks}
    listed_ids = {
        candidate["chunk_id"]
        for retriever_step in ("retrieve.vector", "retrieve.bm25")
        for candidate in steps[retriever_step].detail["chunks"]
    }
    assert fused_ids <= listed_ids
    # Normalized RRF scores are strictly positive and chunks come back ordered by them.
    assert all(chunk.score > 0 for chunk in result.chunks)
    scores = [chunk.score for chunk in result.chunks]
    assert scores == sorted(scores, reverse=True)
    assert result.token_usage.model_calls == 1


async def test_hybrid_bm25_rerank_strategy_reranks_candidates_with_the_rerank_model(
    ingested_harness,
):
    top_k = 3
    result = await run_strategy(
        ingested_harness,
        "hybrid_bm25_rerank",
        parameters={"hybrid_bm25_rerank": {"top_k": top_k}},
    )

    assert_common_result_contract(result, "hybrid_bm25_rerank")
    assert_answer_cites_first_passage(result)
    steps = trace_steps_by_name(result)
    rerank_step = steps["rerank.cross_encoder"]
    assert rerank_step.detail["kept"] == len(result.chunks)
    assert len(result.chunks) == top_k
    # The whole candidate pool is scored and exposed; what was kept is its head.
    scored_candidates = rerank_step.detail["scored_candidates"]
    assert len(scored_candidates) == rerank_step.detail["candidates"]
    assert len(scored_candidates) > top_k
    assert [candidate["chunk_id"] for candidate in scored_candidates[:top_k]] == [
        chunk.chunk_id for chunk in result.chunks
    ]
    assert all(0 < chunk.score <= 1 for chunk in result.chunks)
    assert all(chunk.signals.retrieval_score is not None for chunk in result.chunks)
    assert rerank_step.detail["status"] == "reranked"
    scores = [chunk.score for chunk in result.chunks]
    assert scores == sorted(scores, reverse=True)
    # Only the answer reaches the language model: the rerank model is not an LLM.
    assert result.token_usage.model_calls == 1


async def test_hybrid_bm25_rerank_reads_each_list_to_its_own_depth(ingested_harness):
    result = await run_strategy(
        ingested_harness,
        "hybrid_bm25_rerank",
        parameters={
            "hybrid_bm25_rerank": {
                "top_k": 3,
                "rerank_candidate_count": 20,
                "vector_candidate_count": 50,
            }
        },
    )

    steps = trace_steps_by_name(result)
    assert steps["retrieve.vector"].detail["top_k"] == 50
    assert steps["retrieve.bm25"].detail["top_k"] == 20


async def test_hybrid_bm25_rerank_strategy_can_rerank_with_the_decision_model(ingested_harness):
    result = await run_strategy(
        ingested_harness,
        "hybrid_bm25_rerank",
        parameters={"hybrid_bm25_rerank": {"top_k": 3, "reranker": "decision"}},
    )

    steps = trace_steps_by_name(result)
    assert steps["rerank.decision"].detail["status"] == "reranked"
    assert "rerank.cross_encoder" not in steps
    scores = [chunk.score for chunk in result.chunks]
    assert scores == sorted(scores, reverse=True)


async def test_evidence_judge_strategy_attaches_verdicts_from_judge_llm(ingested_harness):
    result = await run_strategy(ingested_harness, "evidence_judge")

    assert_common_result_contract(result, "evidence_judge")
    assert_answer_cites_first_passage(result)
    steps = trace_steps_by_name(result)
    assert "rerank.evidence_judge" in steps
    assert steps["rerank.evidence_judge"].detail["model"] == "fake-judge"
    verdicts = [
        chunk.signals.evidence_verdict
        for chunk in result.chunks
        if chunk.signals.evidence_verdict is not None
    ]
    assert len(verdicts) == len(result.chunks)
    relevant_count = sum(1 for verdict in verdicts if verdict == "relevant")
    assert relevant_count == RELEVANT_VERDICT_COUNT
    assert all(chunk.signals.evidence_reason is not None for chunk in result.chunks)
    # Dropped candidates keep their verdict in the trace.
    scored_candidates = steps["rerank.evidence_judge"].detail["scored_candidates"]
    assert len(scored_candidates) == steps["rerank.evidence_judge"].detail["candidates"]
    assert all(
        candidate["signals"]["evidence_verdict"] is not None for candidate in scored_candidates
    )
    # The judge call and the answer call are both accounted to the run's usage.
    assert result.token_usage.model_calls == 2


async def test_knowledge_graph_strategy_expands_seeds_through_graph_neighborhood(
    ingested_harness,
):
    result = await run_strategy(ingested_harness, "knowledge_graph")

    assert_common_result_contract(result, "knowledge_graph")
    assert_answer_cites_first_passage(result)
    steps = trace_steps_by_name(result)
    assert set(steps) >= {"graph.seed", "graph.expand", "graph.rank", "answer.synthesize"}
    seed_paths = steps["graph.seed"].detail["concepts"]
    assert seed_paths, "the query must seed at least one concept"
    assert all(path.startswith(f"{DEMO_KNOWLEDGE_BASE_ID}/") for path in seed_paths)
    assert steps["graph.expand"].detail["nodes"] >= len(seed_paths)
    assert result.chunks
    rank_detail = steps["graph.rank"].detail
    assert rank_detail["candidates"] >= rank_detail["selected"] == len(result.chunks)
    assert len(rank_detail["chunks"]) == rank_detail["candidates"]
    # Seeds sit at hop 0; expanded neighbors carry how far they are from a seed.
    hops = [chunk.signals.graph_hops for chunk in result.chunks]
    assert 0 in hops
    assert all(isinstance(hop, int) and hop >= 0 for hop in hops)


async def test_agentic_strategy_executes_search_tool_before_answering(ingested_harness):
    result = await run_strategy(ingested_harness, "agentic")

    assert_common_result_contract(result, "agentic")
    steps = trace_steps_by_name(result)
    assert "agent.tool:search" in steps
    assert steps["agent.tool:search"].detail["arguments"] == {
        "query": AGENTIC_SEARCH_QUERY,
        "top_k": 3,
    }
    assert steps["agent.done"].detail["stop_reason"] == "model_answered"
    assert result.answer == FAKE_ANSWER
    assert all(chunk.signals.found_by == "search" for chunk in result.chunks)
    assert result.token_usage.model_calls == 2

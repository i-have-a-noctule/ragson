from collections.abc import Mapping
from typing import override

from pydantic import JsonValue

from ragson_sdk.answering.generators.single_prompt import SinglePromptAnswerGenerator
from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.core.usage_recording import recording_usage
from ragson_sdk.language_models.schemas import CompletionResult, ToolCall, ToolSpec
from ragson_sdk.query_enrichment.schemas import (
    EnrichmentOutcome,
    EnrichmentStep,
    EnrichmentTechnique,
    QueryPlan,
)
from ragson_sdk.reranking.schemas import RerankerName, RerankResult, RerankStatus
from ragson_sdk.retrieval.schemas import (
    FusionDetails,
    GraphExpansionDetails,
    RankedList,
    RetrievalResult,
    RetrieverName,
)
from ragson_sdk.selection.schemas import MinimumScoreConfig
from ragson_sdk.selection.selectors.minimum_score import MinimumScoreContextSelector
from ragson_sdk.strategies.agent_tools.base import AgentTool, AgentToolContext, AgentToolOutput
from ragson_sdk.strategies.answering_step import answer_with
from ragson_sdk.strategies.audit import cited_chunk_ids
from ragson_sdk.strategies.rag_strategies.agentic import AgenticRAGStrategy
from ragson_sdk.strategies.run import StrategyRun
from ragson_sdk.strategies.schemas import AgenticParameters, RAGQuery
from ragson_sdk.strategies.selection_step import record_selection, select_context
from ragson_sdk.testing.language_models import FakeLanguageModel, ScriptedLanguageModel
from ragson_sdk.tracing.noop import NoopTracingRuntime

QUESTION = "How many days does the refund take?"
VECTOR_SEARCH_MS = 80.0
BM25_SEARCH_MS = 5.0
FUSION_MS = 1.5
RERANK_MS = 12.0


def passage(chunk_id: str, score: float, text: str = "") -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=chunk_id,
        knowledge_base_id="docs",
        concept_path=f"policies/{chunk_id}.md",
        ordinal=0,
        text=text or chunk_id,
        content_hash=chunk_id,
        score=score,
    )


def fresh_run() -> StrategyRun:
    return StrategyRun(tracing=NoopTracingRuntime())


def hybrid_retrieval() -> RetrievalResult:
    vector = (passage("refund", 0.9), passage("payments", 0.8))
    bm25 = (passage("payments", 1.0), passage("blog", 0.4))
    fused = (passage("payments", 0.95), passage("refund", 0.7), passage("blog", 0.2))
    return RetrievalResult(
        retriever=RetrieverName.HYBRID,
        top_k=2,
        chunks=fused[:2],
        candidates=fused,
        latency_ms=VECTOR_SEARCH_MS + FUSION_MS,
        details=FusionDetails(
            ranked_lists=(
                RankedList(label="vector", top_k=2, chunks=vector, latency_ms=VECTOR_SEARCH_MS),
                RankedList(label="bm25", top_k=2, chunks=bm25, latency_ms=BM25_SEARCH_MS),
            ),
            latency_ms=FUSION_MS,
        ),
    )


def test_each_search_of_a_hybrid_run_keeps_the_time_it_took_itself():
    run = fresh_run()

    run.record_retrieval(hybrid_retrieval())

    assert [(step.step, step.latency_ms) for step in run.steps] == [
        ("retrieve.vector", VECTOR_SEARCH_MS),
        ("retrieve.bm25", BM25_SEARCH_MS),
        ("fuse.reciprocal_rank_fusion", FUSION_MS),
    ]


def test_a_hybrid_run_audits_each_list_and_every_fused_candidate():
    run = fresh_run()

    run.record_retrieval(hybrid_retrieval())

    query, retrieve_vector, retrieve_bm25, fuse = run.audit_for(QUESTION)
    assert query.search_queries == (QUESTION,)
    assert [retrieve_vector.kind, retrieve_bm25.kind, fuse.kind] == ["retrieve", "retrieve", "fuse"]
    assert retrieve_vector.step == "retrieve.vector"
    assert [(item.chunk_id, item.kept) for item in fuse.passages] == [
        ("payments", True),
        ("refund", True),
        ("blog", False),
    ]
    assert [item.kept for item in retrieve_bm25.passages] == [True, False]


def test_a_graph_run_keeps_the_time_of_the_seed_search_and_of_the_expansion():
    run = fresh_run()
    seeds = (passage("refund", 0.9), passage("payments", 0.6))
    seed_ms, expansion_ms = 70.0, 20.0

    run.record_retrieval(
        RetrievalResult(
            retriever=RetrieverName.GRAPH,
            top_k=2,
            chunks=seeds,
            candidates=seeds,
            latency_ms=seed_ms + expansion_ms,
            details=GraphExpansionDetails(
                seed_paths=("docs/policies/refund.md",),
                expanded_nodes=2,
                links=1,
                max_hops=1,
                neighbor_score_decay=0.5,
                seed_latency_ms=seed_ms,
                expansion_latency_ms=expansion_ms,
            ),
        )
    )

    latency_by_step = {step.step: step.latency_ms for step in run.steps}
    assert latency_by_step["graph.seed"] == seed_ms
    assert latency_by_step["graph.expand"] == expansion_ms


def test_a_rerank_records_the_rank_each_passage_had_before():
    run = fresh_run()
    retrieval = hybrid_retrieval()
    run.record_retrieval(retrieval)
    reranked = (passage("blog", 0.9), passage("payments", 0.5), passage("refund", 0.1))

    run.record_reranking(
        "rerank.cross_encoder",
        RerankResult(
            reranker=RerankerName.CROSS_ENCODER,
            model="cross",
            status=RerankStatus.RERANKED,
            chunks=reranked[:1],
            candidates=reranked,
        ),
        reranked[:1],
        {},
        latency_ms=RERANK_MS,
    )

    rerank = run.audit_for(QUESTION)[-1]
    assert rerank.latency_ms == RERANK_MS
    assert [(item.rank, item.previous_rank, item.kept) for item in rerank.passages] == [
        (1, 3, True),
        (2, 1, False),
        (3, 2, False),
    ]


def test_a_rerank_fallback_is_kept_on_the_run():
    run = fresh_run()
    run.record_retrieval(hybrid_retrieval())
    candidates = (passage("refund", 0.9), passage("payments", 0.5))

    run.record_reranking(
        "rerank.cross_encoder",
        RerankResult(
            reranker=RerankerName.CROSS_ENCODER,
            model="cross",
            status=RerankStatus.FALLBACK,
            error="model unreachable",
            chunks=candidates,
            candidates=candidates,
        ),
        candidates,
        {},
        latency_ms=RERANK_MS,
    )

    assert run.fallbacks == ("rerank.cross_encoder: model unreachable",)


def test_a_run_reports_its_usage_to_the_recorder_as_it_spends_it():
    run = fresh_run()
    with recording_usage() as recorder:
        run.add_usage(ModelUsage(prompt_tokens=10, completion_tokens=2, cost_usd=0.25))
        run.add_usage(ModelUsage(prompt_tokens=5, cost_usd=0.5))

    assert recorder.total.prompt_tokens == 15
    assert recorder.total.cost_usd == 0.75


async def test_selection_names_what_each_step_dropped_and_why():
    run = fresh_run()
    run.record_retrieval(hybrid_retrieval())
    selector = MinimumScoreContextSelector(config=MinimumScoreConfig(minimum_score=0.5))
    candidates = (passage("a", 0.9), passage("b", 0.8), passage("low", 0.1))

    selection = await select_context((selector,), candidates, top_k=1)
    record_selection(run, selection)

    select = run.audit_for(QUESTION)[-1]
    assert select.kind == "select"
    assert [(drop.chunk_id, drop.reason) for drop in select.dropped] == [
        ("low", "below_minimum_score"),
        ("b", "cut_by_top_k"),
    ]
    assert [item.chunk_id for item in select.passages] == ["a"]


async def test_an_answer_records_the_prompt_sent_and_the_answer():
    run = fresh_run()
    generator = SinglePromptAnswerGenerator(language_model=FakeLanguageModel())
    long_passage = passage("refund", 0.9)
    query = RAGQuery(query=QUESTION, strategy="simple", knowledge_base_ids=("docs",))

    outcome = await answer_with(generator, query, (long_passage,), run)

    prompt, answer = run.audit_for(QUESTION)
    assert prompt.prompt is not None
    assert prompt.prompt.prompt_name == "answer.generate"
    assert "Passages:" in prompt.prompt.data
    assert answer.answer == outcome.answer


class EchoTool(AgentTool):
    name = "search"

    @override
    def spec(self) -> ToolSpec:
        return ToolSpec(name=self.name, description="Echoes a passage.", parameters_schema={})

    @override
    async def run(
        self, arguments: Mapping[str, JsonValue], context: AgentToolContext
    ) -> AgentToolOutput:
        found = passage(str(arguments["query"]), 0.5)
        return AgentToolOutput(text=found.text, touched_chunks=(found,))


async def test_an_agentic_run_lists_its_tool_calls_in_order():
    language_model = FakeLanguageModel()
    language_model.tool_script = [
        CompletionResult(
            content=None,
            tool_calls=(
                ToolCall(call_id="1", name="search", arguments={"query": "refund"}),
                ToolCall(call_id="2", name="search", arguments={"query": "payments"}),
            ),
        ),
        CompletionResult(content="Ten days."),
    ]
    strategy = AgenticRAGStrategy(
        language_model=language_model, tools=(EchoTool(),), parameters=AgenticParameters()
    )

    result = await strategy.execute(
        RAGQuery(query=QUESTION, strategy="agentic", knowledge_base_ids=("docs",))
    )

    assert [stage.kind for stage in result.audit] == [
        "prompt",
        "tool_call",
        "tool_call",
        "answer",
    ]
    assert [stage.tool_arguments for stage in result.audit if stage.kind == "tool_call"] == [
        {"query": "refund"},
        {"query": "payments"},
    ]
    assert result.audit[-1].answer == "Ten days."


def test_the_lists_of_one_fusion_share_a_parallel_group_and_the_fusion_keeps_their_ranks():
    run = fresh_run()

    run.record_retrieval(hybrid_retrieval())

    _, retrieve_vector, retrieve_bm25, fuse = run.audit_for(QUESTION)
    assert retrieve_vector.parallel_group is not None
    assert retrieve_vector.parallel_group == retrieve_bm25.parallel_group
    assert fuse.parallel_group is None
    assert [
        (item.chunk_id, [(rank.step, rank.rank) for rank in item.input_ranks])
        for item in fuse.passages
    ] == [
        ("payments", [("retrieve.vector", 2), ("retrieve.bm25", 1)]),
        ("refund", [("retrieve.vector", 1)]),
        ("blog", [("retrieve.bm25", 2)]),
    ]


def test_two_searches_open_two_parallel_groups():
    run = fresh_run()

    run.record_retrieval(hybrid_retrieval())
    first_group = run.audit_for(QUESTION)[1].parallel_group
    run.record_retrieval(hybrid_retrieval())

    assert run.audit_for(QUESTION)[-2].parallel_group != first_group


def test_each_enrichment_technique_is_a_stage_that_reads_the_queries_before_it():
    run = fresh_run()
    rewritten = "refund duration in days"
    expanded = (rewritten, "refund processing time")
    usage = ModelUsage(prompt_tokens=40, completion_tokens=8, cost_usd=0.001, calls=1)

    run.record_enrichment(
        EnrichmentOutcome(
            plan=QueryPlan(question=QUESTION, search_queries=expanded),
            steps=(
                EnrichmentStep(
                    technique=EnrichmentTechnique.REWRITING,
                    search_queries=(rewritten,),
                    model="mini",
                    usage=usage,
                    latency_ms=40.0,
                ),
                EnrichmentStep(
                    technique=EnrichmentTechnique.EXPANSION,
                    search_queries=expanded,
                    model="mini",
                    latency_ms=60.0,
                ),
            ),
        ),
        route_widened=False,
    )

    rewrite, expansion = run.audit_for(QUESTION)
    assert (rewrite.step, rewrite.input_queries, rewrite.search_queries) == (
        "enrich.rewriting",
        (QUESTION,),
        (rewritten,),
    )
    assert (expansion.step, expansion.input_queries, expansion.search_queries) == (
        "enrich.expansion",
        (rewritten,),
        expanded,
    )
    assert (rewrite.model, rewrite.usage, rewrite.latency_ms) == ("mini", usage, 40.0)
    assert expansion.usage is None


def test_a_rerank_stage_names_its_model_and_its_usage():
    run = fresh_run()
    run.record_retrieval(hybrid_retrieval())
    reranked = (passage("refund", 0.9),)
    usage = ModelUsage(prompt_tokens=120, calls=1)

    run.record_reranking(
        "rerank.provider",
        RerankResult(
            reranker=RerankerName.CROSS_ENCODER,
            model="rerank-v3",
            status=RerankStatus.RERANKED,
            chunks=reranked,
            candidates=reranked,
            usage=usage,
        ),
        reranked,
        {},
        latency_ms=RERANK_MS,
    )

    rerank = run.audit_for(QUESTION)[-1]
    assert (rerank.model, rerank.usage) == ("rerank-v3", usage)


def test_an_answer_cites_the_evidence_whose_path_it_names():
    evidence = (passage("refund", 0.9), passage("payments", 0.5), passage("blog", 0.4))

    cited = cited_chunk_ids(
        "Ten days [policies/refund.md]. Paid by card [policies/blog.md] [policies/refund.md].",
        evidence,
    )

    assert cited == ("refund", "blog")


async def test_an_answer_stage_names_its_model_and_the_passages_it_cites():
    run = fresh_run()
    language_model = ScriptedLanguageModel(["Ten days [policies/refund.md]."])
    generator = SinglePromptAnswerGenerator(language_model=language_model)
    query = RAGQuery(query=QUESTION, strategy="simple", knowledge_base_ids=("docs",))

    await answer_with(generator, query, (passage("refund", 0.9), passage("blog", 0.2)), run)

    answer = run.audit_for(QUESTION)[-1]
    assert answer.model == generator.model_name
    assert answer.cited_chunk_ids == ("refund",)

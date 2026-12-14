from pathlib import Path

import pytest

from ragson_sdk.language_models.schemas import CompletionResult, ToolCall
from ragson_sdk.prompts.schemas import PromptName
from ragson_sdk.query_enrichment.schemas import (
    DecompositionSettings,
    QueryEnrichmentConfig,
    RewritingSettings,
    RoutingSettings,
)
from ragson_sdk.strategies.errors import EnrichmentUnsupportedError
from ragson_sdk.strategies.schemas import RAGQuery, StrategyName, StrategyParameterSet
from ragson_sdk.testing.language_models import (
    FAKE_REWRITTEN_QUERY,
    FAKE_SUB_QUESTIONS,
    FAKE_USAGE,
)
from ragson_server.application.jobs.schemas import Contender
from ragson_server.application.knowledge_bases.root_folders import knowledge_base_root_folders
from ragson_server.infrastructure.app_database.schemas import ExperimentSummary
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, TestHarness, build_ingested_harness
from tests.test_api_e2e import contender, demo_experiment_request, make_experiment_client

QUESTION = "¿Cómo funciona la búsqueda híbrida?"
REWRITING = QueryEnrichmentConfig(rewriting=RewritingSettings())
RETRIEVAL_STRATEGIES: list[StrategyName] = [
    "simple",
    "hybrid_bm25",
    "hybrid_bm25_rerank",
    "evidence_judge",
    "knowledge_graph",
]


@pytest.fixture
def ingested_harness(tmp_path) -> TestHarness:
    harness, _pipeline = build_ingested_harness(tmp_path)
    return harness


def enriched_query(strategy: StrategyName, config: QueryEnrichmentConfig) -> RAGQuery:
    return RAGQuery(
        query=QUESTION,
        strategy=strategy,
        knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,),
        query_enrichment=config,
    )


@pytest.mark.parametrize("strategy", RETRIEVAL_STRATEGIES)
async def test_every_retrieval_architecture_searches_the_rewritten_question(
    ingested_harness: TestHarness, strategy: StrategyName
):
    result = await ingested_harness.execute(enriched_query(strategy, REWRITING))

    assert result.query == QUESTION
    assert result.trace[0].step == "enrich.rewriting"
    assert result.enrichment is not None
    assert result.enrichment.search_queries == (FAKE_REWRITTEN_QUERY,)
    assert "query_enrichment" in result.latency_breakdown


async def test_a_contender_without_enrichment_searches_the_question_as_written(
    ingested_harness: TestHarness,
):
    result = await ingested_harness.execute(enriched_query("simple", QueryEnrichmentConfig()))

    assert result.enrichment is None
    assert not any(step.step.startswith("enrich.") for step in result.trace)


async def test_routing_searches_only_the_chosen_root_folder(ingested_harness: TestHarness):
    result = await ingested_harness.execute(
        enriched_query("simple", QueryEnrichmentConfig(routing=RoutingSettings()))
    )

    assert result.enrichment is not None
    assert result.enrichment.root_folders == ("concepts",)
    assert all(chunk.concept_path.startswith("concepts/") for chunk in result.chunks)


async def test_agentic_refuses_every_technique_but_rewriting(ingested_harness: TestHarness):
    with pytest.raises(EnrichmentUnsupportedError):
        await ingested_harness.execute(
            enriched_query("agentic", QueryEnrichmentConfig(routing=RoutingSettings()))
        )


def test_the_root_folders_are_the_visible_top_level_folders(tmp_path: Path):
    for folder in ("policies", "finance", ".parsed", "policies/hr"):
        (tmp_path / "noctule" / folder).mkdir(parents=True)
    (tmp_path / "noctule" / "index.md").write_text("# Index")

    assert knowledge_base_root_folders(tmp_path, ["noctule", "absent"]) == ("finance", "policies")


def test_a_contender_saved_before_enrichment_still_loads():
    saved = Contender.model_validate(
        {
            "contender_id": "simple",
            "strategy": "simple",
            "index_id": "default",
            "parameters": {},
            "provider_selections": {},
        }
    )

    assert saved.query_enrichment == QueryEnrichmentConfig()


def test_an_agentic_contender_with_routing_is_refused_before_the_run(tmp_path: Path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        response = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[contender("agentic", query_enrichment={"routing": {}})]
            ),
        )

    assert response.status_code == 422, response.text
    assert "routing" in response.json()["detail"]


def test_the_catalog_lists_every_technique(tmp_path: Path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        response = client.get("/rag/query-enrichment")

    assert response.status_code == 200, response.text
    catalog = response.json()
    assert [entry["technique"] for entry in catalog] == [
        "routing",
        "rewriting",
        "decomposition",
        "expansion",
        "hypothetical_answer",
    ]
    assert all(entry["available"] for entry in catalog)


def test_the_summary_of_an_experiment_with_multi_query_still_lists():
    summary = ExperimentSummary.model_validate(
        {
            "experiment_id": "old",
            "name": "Old sweep",
            "status": "completed",
            "testset_id": "demo",
            "knowledge_base_id": "demo_kb",
            "strategies": ["simple", "multi_query"],
            "created_at": "2026-11-01T10:00:00Z",
        }
    )

    assert summary.strategies == ("simple",)


async def test_the_enriched_lists_are_fused_with_the_fusion_of_the_contender(
    ingested_harness: TestHarness,
):
    query = enriched_query(
        "hybrid_bm25", QueryEnrichmentConfig(decomposition=DecompositionSettings())
    ).model_copy(
        update={
            "parameters": StrategyParameterSet.model_validate(
                {"hybrid_bm25": {"rank_fusion_smoothing_constant": 7}}
            )
        }
    )

    result = await ingested_harness.execute(query)

    enriched_fusion = next(
        step for step in result.trace if step.step.startswith("fuse.") and "lists" in step.detail
    )
    assert enriched_fusion.detail["lists"] == len(FAKE_SUB_QUESTIONS)
    assert enriched_fusion.detail["smoothing_constant"] == 7


async def test_a_search_tool_contender_searches_the_keywords_of_its_model_unenriched(
    ingested_harness: TestHarness,
):
    ingested_harness.language_model.tool_script = [
        CompletionResult(
            content="",
            tool_calls=(ToolCall(call_id="call_0", name="search", arguments={"query": "BM25"}),),
            usage=FAKE_USAGE,
        )
    ]
    query = enriched_query("simple", REWRITING).model_copy(
        update={
            "parameters": StrategyParameterSet.model_validate(
                {"simple": {"context_delivery": "search_tool"}}
            )
        }
    )

    result = await ingested_harness.execute(query)

    assert result.enrichment is None
    assert not any(step.step.startswith("enrich.") for step in result.trace)
    assert all(
        request.prompt_name != PromptName.ENRICH_REWRITE
        for request in ingested_harness.language_model.requests
    )

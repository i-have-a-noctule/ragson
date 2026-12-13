from ragson_sdk.query_enrichment.chain import QueryEnrichmentChain
from ragson_sdk.query_enrichment.enrichers.rewriting import RewritingEnricher
from ragson_sdk.query_enrichment.schemas import (
    EnrichmentTechnique,
    ExpansionSettings,
    QueryEnrichmentConfig,
    RewritingSettings,
    RoutingSettings,
)
from ragson_sdk.strategies.catalog import (
    ALL_STRATEGY_REQUIREMENTS,
    strategy_catalog,
    unsupported_enrichments,
)
from ragson_sdk.strategies.rag_strategies.agentic import AgenticRAGStrategy
from ragson_sdk.strategies.schemas import AgenticParameters, RAGQuery
from ragson_sdk.testing.language_models import FAKE_REWRITTEN_QUERY, FakeLanguageModel

QUESTION = "¿Puedo recuperar algo si cancelo antes?"


def test_agentic_supports_only_rewriting():
    config = QueryEnrichmentConfig(
        routing=RoutingSettings(), rewriting=RewritingSettings(), expansion=ExpansionSettings()
    )

    assert unsupported_enrichments("agentic", config) == (
        EnrichmentTechnique.ROUTING,
        EnrichmentTechnique.EXPANSION,
    )
    assert unsupported_enrichments("simple", config) == ()


def test_the_catalog_lists_the_techniques_of_each_strategy():
    techniques_by_strategy = {
        entry.strategy: entry.enrichment_techniques
        for entry in strategy_catalog(
            satisfied_requirements=ALL_STRATEGY_REQUIREMENTS, requirement_reasons={}
        )
    }

    assert techniques_by_strategy["agentic"] == [EnrichmentTechnique.REWRITING]
    assert len(techniques_by_strategy["simple"]) == len(EnrichmentTechnique)


async def test_the_agent_answers_the_original_question_and_gets_the_rewrite_as_a_search_query():
    language_model = FakeLanguageModel()
    strategy = AgenticRAGStrategy(
        language_model=language_model,
        tools=(),
        parameters=AgenticParameters(),
        question_enrichment=QueryEnrichmentChain(
            enrichers=[
                RewritingEnricher(language_model=language_model, settings=RewritingSettings())
            ]
        ),
    )

    result = await strategy.execute(
        RAGQuery(query=QUESTION, strategy="agentic", knowledge_base_ids=("demo",))
    )

    navigation_data = language_model.requests[1].messages[-1].content or ""
    assert f"Question: {QUESTION}" in navigation_data
    assert f"Suggested search query: {FAKE_REWRITTEN_QUERY}" in navigation_data
    assert result.query == QUESTION
    assert result.enrichment is not None
    assert result.enrichment.search_queries == (FAKE_REWRITTEN_QUERY,)
    assert result.trace[0].step == "enrich.rewriting"
    assert "query_enrichment" in result.latency_breakdown

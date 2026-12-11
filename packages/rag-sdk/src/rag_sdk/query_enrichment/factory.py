from rag_sdk.decisions.base import DecisionModel
from rag_sdk.language_models.base import LanguageModel
from rag_sdk.query_enrichment.base import QueryEnricher
from rag_sdk.query_enrichment.chain import QueryEnrichmentChain
from rag_sdk.query_enrichment.enrichers.decomposition import DecompositionEnricher
from rag_sdk.query_enrichment.enrichers.expansion import ExpansionEnricher
from rag_sdk.query_enrichment.enrichers.hypothetical_answer import HypotheticalAnswerEnricher
from rag_sdk.query_enrichment.enrichers.rewriting import RewritingEnricher
from rag_sdk.query_enrichment.enrichers.routing import RootFolderRouter
from rag_sdk.query_enrichment.errors import EnrichmentUnavailableError
from rag_sdk.query_enrichment.schemas import EnrichmentTechnique, QueryEnrichmentConfig
from rag_sdk.tracing.base import TracingRuntime

ROUTING_NEEDS_DECISION_MODEL_REASON = (
    "routing needs a decision model; choose one for the Decision role in Models"
)


def build_query_enrichment(
    config: QueryEnrichmentConfig,
    *,
    language_model: LanguageModel,
    decision_model: DecisionModel | None,
    temperature: float | None = None,
    tracing: TracingRuntime | None = None,
) -> QueryEnrichmentChain | None:
    """The chain of the enabled techniques, or None when every technique is off."""
    enrichers: list[QueryEnricher] = []
    if config.routing is not None:
        if decision_model is None:
            raise EnrichmentUnavailableError(
                technique=EnrichmentTechnique.ROUTING, reason=ROUTING_NEEDS_DECISION_MODEL_REASON
            )
        enrichers.append(
            RootFolderRouter(
                decision_model=decision_model, settings=config.routing, tracing=tracing
            )
        )
    if config.rewriting is not None:
        enrichers.append(
            RewritingEnricher(
                language_model=language_model,
                settings=config.rewriting,
                temperature=temperature,
                tracing=tracing,
            )
        )
    if config.decomposition is not None:
        enrichers.append(
            DecompositionEnricher(
                language_model=language_model,
                settings=config.decomposition,
                temperature=temperature,
                tracing=tracing,
            )
        )
    if config.expansion is not None:
        enrichers.append(
            ExpansionEnricher(
                language_model=language_model,
                settings=config.expansion,
                temperature=temperature,
                tracing=tracing,
            )
        )
    if config.hypothetical_answer is not None:
        enrichers.append(
            HypotheticalAnswerEnricher(
                language_model=language_model,
                settings=config.hypothetical_answer,
                temperature=temperature,
                tracing=tracing,
            )
        )
    return QueryEnrichmentChain(enrichers=enrichers) if enrichers else None

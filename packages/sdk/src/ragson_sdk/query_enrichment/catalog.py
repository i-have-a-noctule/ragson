from collections.abc import Mapping

from ragson_sdk.core.parameters import describe_parameters
from ragson_sdk.query_enrichment.schemas import (
    ENRICHMENT_ORDER,
    ENRICHMENT_SETTINGS_MODELS,
    LANGUAGE_MODEL_TECHNIQUES,
    EnrichmentModelRole,
    EnrichmentTechnique,
    EnrichmentTechniqueCatalog,
)

TECHNIQUE_LABELS: Mapping[EnrichmentTechnique, str] = {
    EnrichmentTechnique.ROUTING: "Route",
    EnrichmentTechnique.REWRITING: "Rewrite",
    EnrichmentTechnique.DECOMPOSITION: "Decompose",
    EnrichmentTechnique.EXPANSION: "Expand",
    EnrichmentTechnique.HYPOTHETICAL_ANSWER: "Hypothetical answer",
}
TECHNIQUE_DESCRIPTIONS: Mapping[EnrichmentTechnique, str] = {
    EnrichmentTechnique.ROUTING: (
        "The decision model picks the root folders of the knowledge base that the question "
        "needs, and the search runs only in them."
    ),
    EnrichmentTechnique.REWRITING: (
        "The enrichment model rewrites the question into a clear search query."
    ),
    EnrichmentTechnique.DECOMPOSITION: (
        "The enrichment model splits a question into sub-questions; each one is searched and "
        "the lists are fused."
    ),
    EnrichmentTechnique.EXPANSION: (
        "The enrichment model adds related terms to each search query."
    ),
    EnrichmentTechnique.HYPOTHETICAL_ANSWER: (
        "The enrichment model writes a short answer, and the search uses it, since it reads "
        "like the documents."
    ),
}


def _model_role_of(technique: EnrichmentTechnique) -> EnrichmentModelRole:
    return "enrichment_llm" if technique in LANGUAGE_MODEL_TECHNIQUES else "decision"


def enrichment_catalog(
    *, decision_model_available: bool, missing_decision_model_reason: str
) -> list[EnrichmentTechniqueCatalog]:
    """The caller words the reason, so it can say where its users choose a decision model."""
    catalog: list[EnrichmentTechniqueCatalog] = []
    for technique in ENRICHMENT_ORDER:
        needs_missing_decision_model = (
            technique == EnrichmentTechnique.ROUTING and not decision_model_available
        )
        reason = missing_decision_model_reason if needs_missing_decision_model else None
        catalog.append(
            EnrichmentTechniqueCatalog(
                technique=technique,
                label=TECHNIQUE_LABELS[technique],
                description=TECHNIQUE_DESCRIPTIONS[technique],
                model_role=_model_role_of(technique),
                parameters=describe_parameters(ENRICHMENT_SETTINGS_MODELS[technique]),
                available=reason is None,
                unavailable_reason=reason,
            )
        )
    return catalog

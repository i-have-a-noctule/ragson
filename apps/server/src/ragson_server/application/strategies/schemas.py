from dataclasses import dataclass

from ragson_sdk.decisions.base import DecisionModel
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.reranking.base import Reranker
from ragson_sdk.strategies.schemas import ProviderProvenance, StrategyRequirement
from ragson_sdk.vector_stores.base import VectorStore

REQUIREMENTS_GUARANTEED_BY_PROVIDERS = frozenset({StrategyRequirement.EVIDENCE_JUDGE})


def satisfied_requirements_of(
    *, has_reranker: bool, has_graph_store: bool
) -> frozenset[StrategyRequirement]:
    """A reranker is a rerank model or a decision model; the judge falls back to the LLM."""
    reranker_requirements = (
        frozenset({StrategyRequirement.RERANKER}) if has_reranker else frozenset()
    )
    graph_requirements = (
        frozenset({StrategyRequirement.GRAPH_STORE}) if has_graph_store else frozenset()
    )
    return REQUIREMENTS_GUARANTEED_BY_PROVIDERS | reranker_requirements | graph_requirements


@dataclass(frozen=True)
class StrategyComponents:
    language_model: LanguageModel
    judge_language_model: LanguageModel
    enrichment_language_model: LanguageModel
    embedding_model: EmbeddingModel
    reranker: Reranker | None
    decision_reranker: Reranker | None
    evidence_judge_reranker: Reranker
    vector_store: VectorStore
    graph_store: GraphStore | None
    lexical_store: LexicalStore
    vector_store_connection_id: str
    # The decision model that routes a question to the root folders.
    routing_model: DecisionModel | None = None
    provenance: tuple[ProviderProvenance, ...] = ()

    @property
    def satisfied_requirements(self) -> frozenset[StrategyRequirement]:
        return satisfied_requirements_of(
            has_reranker=self.reranker is not None or self.decision_reranker is not None,
            has_graph_store=self.graph_store is not None,
        )

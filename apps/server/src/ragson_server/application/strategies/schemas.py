from dataclasses import dataclass

from ragson_sdk.decisions.base import DecisionModel
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.reranking.base import Reranker
from ragson_sdk.strategies.schemas import ProviderProvenance, StrategyRequirement
from ragson_sdk.vector_stores.base import VectorStore

REQUIREMENTS_GUARANTEED_BY_PROVIDERS = frozenset(
    {StrategyRequirement.RERANKER, StrategyRequirement.EVIDENCE_JUDGE}
)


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
    decision_model: DecisionModel | None = None
    provenance: tuple[ProviderProvenance, ...] = ()

    @property
    def satisfied_requirements(self) -> frozenset[StrategyRequirement]:
        graph_requirements = (
            frozenset({StrategyRequirement.GRAPH_STORE})
            if self.graph_store is not None
            else frozenset()
        )
        has_reranker = self.reranker is not None or self.decision_reranker is not None
        missing_reranker = (
            frozenset() if has_reranker else frozenset({StrategyRequirement.RERANKER})
        )
        return (REQUIREMENTS_GUARANTEED_BY_PROVIDERS - missing_reranker) | graph_requirements

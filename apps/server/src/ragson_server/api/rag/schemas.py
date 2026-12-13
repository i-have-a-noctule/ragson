from pydantic import Field

from ragson_sdk.chunks.schemas import ConceptFilter
from ragson_sdk.core.schemas import DEFAULT_INDEX_ID, MAXIMUM_QUESTION_CHARACTERS, FrozenModel
from ragson_sdk.query_enrichment.schemas import QueryEnrichmentConfig
from ragson_sdk.strategies.schemas import RAGQuery, StrategyName, StrategyParameterSet
from ragson_server.application.providers.role_schemas import ProviderSelections


class ExecuteQueryRequest(FrozenModel):
    query: str = Field(min_length=1, max_length=MAXIMUM_QUESTION_CHARACTERS)
    strategy: StrategyName
    knowledge_base_ids: tuple[str, ...] = Field(min_length=1)
    index_id: str = DEFAULT_INDEX_ID
    providers: ProviderSelections = ProviderSelections()
    parameters: StrategyParameterSet = StrategyParameterSet()
    query_enrichment: QueryEnrichmentConfig = QueryEnrichmentConfig()
    concept_filter: ConceptFilter | None = None

    @property
    def rag_query(self) -> RAGQuery:
        return RAGQuery(
            query=self.query,
            strategy=self.strategy,
            knowledge_base_ids=self.knowledge_base_ids,
            index_id=self.index_id,
            parameters=self.parameters,
            query_enrichment=self.query_enrichment,
            concept_filter=self.concept_filter,
        )

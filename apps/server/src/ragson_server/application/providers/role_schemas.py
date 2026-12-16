from enum import StrEnum

from pydantic import Field

from ragson_sdk.core.schemas import FrozenModel
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability

CONNECTION_ID_MAX_LENGTH = 128
MODEL_ID_MAX_LENGTH = 256


class ProviderRole(StrEnum):
    LLM = "llm"
    JUDGE_LLM = "judge_llm"
    ENRICHMENT_LLM = "enrichment_llm"
    CHUNK_CONTEXT_LLM = "chunk_context_llm"
    ENTITY_EXTRACTION_LLM = "entity_extraction_llm"
    VISION_LLM = "vision_llm"
    EMBEDDING = "embedding"
    DECISION = "decision"
    ROUTING_DECISION = "routing_decision"
    RERANK_DECISION = "rerank_decision"
    RERANK = "rerank"


ROLE_CAPABILITY: dict[ProviderRole, ProviderCapability] = {
    ProviderRole.LLM: ProviderCapability.LLM,
    ProviderRole.JUDGE_LLM: ProviderCapability.LLM,
    ProviderRole.ENRICHMENT_LLM: ProviderCapability.LLM,
    ProviderRole.CHUNK_CONTEXT_LLM: ProviderCapability.LLM,
    ProviderRole.ENTITY_EXTRACTION_LLM: ProviderCapability.LLM,
    ProviderRole.VISION_LLM: ProviderCapability.LLM,
    ProviderRole.EMBEDDING: ProviderCapability.EMBEDDING,
    ProviderRole.DECISION: ProviderCapability.DECISION,
    ProviderRole.ROUTING_DECISION: ProviderCapability.DECISION,
    ProviderRole.RERANK_DECISION: ProviderCapability.DECISION,
    ProviderRole.RERANK: ProviderCapability.RERANK,
}


class ProviderSelection(FrozenModel):
    connection_id: str = Field(min_length=1, max_length=CONNECTION_ID_MAX_LENGTH)
    model: str = Field(min_length=1, max_length=MODEL_ID_MAX_LENGTH)


class ProviderSelections(FrozenModel):
    llm: ProviderSelection | None = None
    judge_llm: ProviderSelection | None = None
    enrichment_llm: ProviderSelection | None = None
    embedding: ProviderSelection | None = None
    decision: ProviderSelection | None = None
    routing_decision: ProviderSelection | None = None
    rerank_decision: ProviderSelection | None = None
    rerank: ProviderSelection | None = None

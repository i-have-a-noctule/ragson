from enum import StrEnum

from pydantic import Field

from rag_sdk.core.schemas import FrozenModel, ModelUsage


class QueryTransformerName(StrEnum):
    MULTI_QUERY = "multi_query"
    HYPOTHETICAL_ANSWER = "hypothetical_answer"


class TransformRequest(FrozenModel):
    query: str = Field(min_length=1)
    variant_count: int = Field(gt=0)


class QueryVariants(FrozenModel):
    queries: tuple[str, ...]
    usage: ModelUsage = ModelUsage()

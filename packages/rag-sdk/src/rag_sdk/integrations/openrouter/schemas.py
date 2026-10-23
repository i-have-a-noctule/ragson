from pydantic import BaseModel, ConfigDict


class OpenRouterRerankResult(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    index: int
    relevance_score: float


class OpenRouterRerankUsage(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    cost: float | None = None
    total_tokens: int | None = None


class OpenRouterRerankResponse(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    results: tuple[OpenRouterRerankResult, ...]
    usage: OpenRouterRerankUsage | None = None

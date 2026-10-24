from pydantic import BaseModel, ConfigDict


class VercelAIGatewayRerankResult(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    index: int
    relevance_score: float


class VercelAIGatewayRerankResponse(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    results: tuple[VercelAIGatewayRerankResult, ...]

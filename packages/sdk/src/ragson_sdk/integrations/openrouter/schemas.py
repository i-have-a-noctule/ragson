from pydantic import BaseModel, ConfigDict

from ragson_sdk.embedding_batches.openai_batch_format import ResultRow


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


class OpenRouterBatchRequestCounts(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    total: int = 0
    completed: int = 0
    failed: int = 0


class OpenRouterBatchUsage(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    cost: float | None = None


class OpenRouterBatchError(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    message: str | None = None


class OpenRouterBatch(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    id: str
    status: str
    request_counts: OpenRouterBatchRequestCounts | None = None
    usage: OpenRouterBatchUsage | None = None
    error: OpenRouterBatchError | None = None


class OpenRouterBatchResultsPage(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    data: tuple[ResultRow, ...] = ()
    has_more: bool = False
    next_cursor: str | None = None

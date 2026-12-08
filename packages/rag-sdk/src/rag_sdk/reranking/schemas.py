from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field

from rag_sdk.chunks.schemas import EvidenceVerdict, RetrievedChunk
from rag_sdk.core.schemas import FrozenModel, ModelUsage, Score

MAXIMUM_LLM_RELEVANCE_SCORE = 10


class RerankerName(StrEnum):
    LLM_LISTWISE = "llm_listwise"
    EVIDENCE_JUDGE = "evidence_judge"
    PROVIDER = "provider"
    CROSS_ENCODER = "cross_encoder"
    DECISION = "decision"


class RerankStatus(StrEnum):
    RERANKED = "reranked"
    FALLBACK = "fallback"


class RerankRequest(FrozenModel):
    query: str = Field(min_length=1)
    chunks: tuple[RetrievedChunk, ...]
    top_k: int = Field(gt=0)


class PassageJudgment(FrozenModel):
    score: Score
    verdict: EvidenceVerdict | None = None
    reason: str | None = None


class PassageScoring(FrozenModel):
    judgments: dict[str, PassageJudgment]
    usage: ModelUsage = ModelUsage()


class RerankResult(FrozenModel):
    reranker: RerankerName
    model: str
    status: RerankStatus
    chunks: tuple[RetrievedChunk, ...]
    candidates: tuple[RetrievedChunk, ...]
    error: str | None = None
    usage: ModelUsage = ModelUsage()


class NumberedPassageScore(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    id: int
    score: float


class PassageVerdict(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    id: str
    score: float
    verdict: EvidenceVerdict = "unjudged"
    reason: str = ""

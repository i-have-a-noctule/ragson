from typing import ClassVar, override

from ragson_sdk.reranking.base import Reranker
from ragson_sdk.reranking.schemas import (
    PassageJudgment,
    PassageScoring,
    RerankerName,
    RerankRequest,
)

FAKE_RERANKER_MODEL_NAME = "fake-reranker"


class FakeReranker(Reranker):
    name: ClassVar[RerankerName] = RerankerName.CROSS_ENCODER

    @property
    @override
    def model_name(self) -> str:
        return FAKE_RERANKER_MODEL_NAME

    @override
    async def _score(self, request: RerankRequest) -> PassageScoring:
        candidate_count = len(request.chunks)
        return PassageScoring(
            judgments={
                chunk.chunk_id: PassageJudgment(score=1 - position / candidate_count)
                for position, chunk in enumerate(request.chunks)
            }
        )

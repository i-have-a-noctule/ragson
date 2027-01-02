from collections.abc import Sequence
from typing import override

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.errors import ProviderAccountPausedError
from ragson_sdk.decisions.base import DecisionModel
from ragson_sdk.decisions.errors import DecisionFailedError
from ragson_sdk.decisions.schemas import DecisionQuestion, DecisionRequest
from ragson_sdk.reranking.base import Reranker
from ragson_sdk.reranking.errors import RerankingFailedError
from ragson_sdk.reranking.prompts import clipped_search_text
from ragson_sdk.reranking.schemas import (
    PassageJudgment,
    PassageScoring,
    RerankerName,
    RerankRequest,
)
from ragson_sdk.tracing.base import TracingRuntime

QUERY_KEY = "query"


def passage_key(passage_number: int) -> str:
    return f"passage_{passage_number}"


def relevance_question(passage_number: int) -> DecisionQuestion:
    key = passage_key(passage_number)
    return DecisionQuestion(
        question_id=key,
        instructions=f"Does `{key}` help answer `{QUERY_KEY}`?",
        criteria={
            "true": f"{key} answers {QUERY_KEY} or holds part of the answer.",
            "false": f"{key} does not help answer {QUERY_KEY}, even if it is on the same topic.",
        },
    )


def rerank_decision_request(query: str, chunks: Sequence[RetrievedChunk]) -> DecisionRequest:
    numbered_chunks = tuple(enumerate(chunks, start=1))
    return DecisionRequest(
        context={
            QUERY_KEY: query,
            **{
                passage_key(number): clipped_search_text(chunk) for number, chunk in numbered_chunks
            },
        },
        questions=tuple(relevance_question(number) for number, _ in numbered_chunks),
    )


class DecisionReranker(Reranker):
    name = RerankerName.DECISION

    def __init__(
        self, *, decision_model: DecisionModel, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        self._decision_model = decision_model

    @property
    @override
    def model_name(self) -> str:
        return self._decision_model.model_name

    @override
    async def _score(self, request: RerankRequest) -> PassageScoring:
        try:
            decision = await self._decision_model.decide(
                rerank_decision_request(request.query, request.chunks)
            )
        except ProviderAccountPausedError:
            raise
        except DecisionFailedError as error:
            raise RerankingFailedError(f"decision reranking request failed: {error}") from error
        return PassageScoring(
            judgments={
                chunk.chunk_id: PassageJudgment(score=decision.probabilities[passage_key(number)])
                for number, chunk in enumerate(request.chunks, start=1)
            },
            usage=decision.usage,
        )

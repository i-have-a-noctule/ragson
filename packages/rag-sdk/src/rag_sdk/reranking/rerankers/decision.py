from collections.abc import Sequence
from typing import override

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.decisions.base import DecisionModel
from rag_sdk.decisions.errors import DecisionFailedError
from rag_sdk.decisions.schemas import DecisionQuestion, DecisionRequest
from rag_sdk.reranking.base import Reranker
from rag_sdk.reranking.errors import RerankingFailedError
from rag_sdk.reranking.prompts import MAXIMUM_PASSAGE_CHARACTERS
from rag_sdk.reranking.schemas import PassageJudgment, PassageScoring, RerankerName, RerankRequest
from rag_sdk.tracing.base import TracingRuntime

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
    passage_numbers = range(1, len(chunks) + 1)
    return DecisionRequest(
        context={
            QUERY_KEY: query,
            **{
                passage_key(number): chunk.text[:MAXIMUM_PASSAGE_CHARACTERS]
                for number, chunk in zip(passage_numbers, chunks, strict=True)
            },
        },
        questions=tuple(relevance_question(number) for number in passage_numbers),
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
    def _score(self, request: RerankRequest) -> PassageScoring:
        try:
            decision = self._decision_model.decide(
                rerank_decision_request(request.query, request.chunks)
            )
        except DecisionFailedError as error:
            raise RerankingFailedError(f"decision reranking request failed: {error}") from error
        return PassageScoring(
            judgments={
                chunk.chunk_id: PassageJudgment(score=decision.probabilities[passage_key(number)])
                for number, chunk in enumerate(request.chunks, start=1)
            },
            usage=decision.usage,
        )

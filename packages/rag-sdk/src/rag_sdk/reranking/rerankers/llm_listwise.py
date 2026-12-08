from typing import override

from pydantic import TypeAdapter, ValidationError

from rag_sdk.core.ranking import unit_interval
from rag_sdk.language_models.base import LanguageModel
from rag_sdk.language_models.errors import JsonOutputParseError, LanguageModelRequestError
from rag_sdk.language_models.json_output import parse_json_array
from rag_sdk.reranking.base import Reranker
from rag_sdk.reranking.errors import RerankingFailedError, RerankResponseParseError
from rag_sdk.reranking.prompts import (
    LLMListwiseRerankPrompt,
    chunk_ids_by_passage_number,
    passage_prompt_request,
)
from rag_sdk.reranking.schemas import (
    MAXIMUM_LLM_RELEVANCE_SCORE,
    NumberedPassageScore,
    PassageJudgment,
    PassageScoring,
    RerankerName,
    RerankRequest,
)
from rag_sdk.tracing.base import TracingRuntime

passage_score_list_adapter = TypeAdapter(list[NumberedPassageScore])


class LLMListwiseReranker(Reranker):
    name = RerankerName.LLM_LISTWISE

    def __init__(
        self, *, language_model: LanguageModel, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        self._language_model = language_model
        self._prompt = LLMListwiseRerankPrompt()

    @property
    @override
    def model_name(self) -> str:
        return self._language_model.model_name

    @override
    def _score(self, request: RerankRequest) -> PassageScoring:
        prompt_request = passage_prompt_request(request.query, request.chunks)
        try:
            completion = self._language_model.complete(
                self._prompt.completion_request(prompt_request)
            )
        except LanguageModelRequestError as error:
            raise RerankingFailedError(f"listwise reranking request failed: {error}") from error
        try:
            passage_scores = passage_score_list_adapter.validate_python(
                parse_json_array(completion.content)
            )
        except (JsonOutputParseError, ValidationError) as error:
            raise RerankResponseParseError(
                f"listwise reranking response unreadable: {error}", usage=completion.usage
            ) from error
        chunk_ids = chunk_ids_by_passage_number(prompt_request)
        return PassageScoring(
            judgments={
                chunk_ids[entry.id]: PassageJudgment(
                    score=unit_interval(entry.score / MAXIMUM_LLM_RELEVANCE_SCORE)
                )
                for entry in passage_scores
                if entry.id in chunk_ids
            },
            usage=completion.usage,
        )

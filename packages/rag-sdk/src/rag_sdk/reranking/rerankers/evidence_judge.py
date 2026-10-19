from typing import ClassVar

from pydantic import TypeAdapter, ValidationError
from typing_extensions import override

from rag_sdk.chunks.schemas import EvidenceVerdict
from rag_sdk.core.ranking import unit_interval
from rag_sdk.language_models.base import LanguageModel
from rag_sdk.language_models.errors import JsonOutputParseError, LanguageModelRequestError
from rag_sdk.language_models.json_output import parse_json_array
from rag_sdk.language_models.schemas import ChatMessage, CompletionRequest
from rag_sdk.reranking.base import Reranker
from rag_sdk.reranking.errors import RerankingFailedError, RerankResponseParseError
from rag_sdk.reranking.prompts import EvidenceJudgePrompt, passage_prompt_request
from rag_sdk.reranking.schemas import (
    MAXIMUM_LLM_RELEVANCE_SCORE,
    PassageJudgment,
    PassageScoring,
    PassageVerdict,
    RerankerName,
    RerankRequest,
)
from rag_sdk.tracing.base import TracingRuntime

passage_verdict_list_adapter = TypeAdapter(list[PassageVerdict])


class EvidenceJudgeReranker(Reranker):
    name = RerankerName.EVIDENCE_JUDGE
    unjudged_verdict: ClassVar[EvidenceVerdict | None] = "unjudged"

    def __init__(
        self, *, judge_language_model: LanguageModel, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        self._judge_language_model = judge_language_model
        self._prompt = EvidenceJudgePrompt()

    @property
    @override
    def model_name(self) -> str:
        return self._judge_language_model.model_name

    @override
    def _score(self, request: RerankRequest) -> PassageScoring:
        prompt_request = passage_prompt_request(request.query, request.chunks)
        try:
            completion = self._judge_language_model.complete(
                CompletionRequest(
                    messages=(ChatMessage.user(self._prompt.generate(prompt_request)),),
                    prompt_name=self._prompt.name.value,
                )
            )
        except LanguageModelRequestError as error:
            raise RerankingFailedError(f"evidence judge request failed: {error}") from error
        try:
            passage_verdicts = passage_verdict_list_adapter.validate_python(
                parse_json_array(completion.content)
            )
        except (JsonOutputParseError, ValidationError) as error:
            raise RerankResponseParseError(
                f"evidence judge response unreadable: {error}", usage=completion.usage
            ) from error
        return PassageScoring(
            judgments={
                verdict.id: PassageJudgment(
                    score=unit_interval(verdict.score / MAXIMUM_LLM_RELEVANCE_SCORE),
                    verdict=verdict.verdict,
                    reason=verdict.reason,
                )
                for verdict in passage_verdicts
            },
            usage=completion.usage,
        )

from typing import ClassVar, override

from pydantic import TypeAdapter, ValidationError

from ragson_sdk.chunks.schemas import EvidenceVerdict
from ragson_sdk.core.errors import ProviderAccountPausedError
from ragson_sdk.core.ranking import unit_interval
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.language_models.errors import JsonOutputParseError, LanguageModelRequestError
from ragson_sdk.language_models.json_output import parse_json_array
from ragson_sdk.reranking.base import Reranker
from ragson_sdk.reranking.errors import RerankingFailedError, RerankResponseParseError
from ragson_sdk.reranking.prompts import (
    MINIMUM_RELEVANT_SCORE,
    EvidenceJudgePrompt,
    passage_prompt_request,
)
from ragson_sdk.reranking.schemas import (
    MAXIMUM_LLM_RELEVANCE_SCORE,
    PassageJudgment,
    PassageScoring,
    PassageVerdict,
    RerankerName,
    RerankRequest,
)
from ragson_sdk.tracing.base import TracingRuntime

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
    async def _score(self, request: RerankRequest) -> PassageScoring:
        prompt_request = passage_prompt_request(request.query, request.chunks)
        try:
            completion = await self._judge_language_model.complete(
                self._prompt.completion_request(prompt_request, temperature=request.temperature)
            )
        except ProviderAccountPausedError:
            raise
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
        judged_ids = {verdict.id for verdict in passage_verdicts}
        candidate_ids = {chunk.chunk_id for chunk in request.chunks}
        if judged_ids != candidate_ids:
            raise RerankResponseParseError(
                "evidence judge response does not judge every passage: "
                f"missing {sorted(candidate_ids - judged_ids)}, "
                f"unknown {sorted(judged_ids - candidate_ids)}",
                usage=completion.usage,
            )
        return PassageScoring(
            judgments={
                verdict.id: PassageJudgment(
                    score=unit_interval(verdict.score / MAXIMUM_LLM_RELEVANCE_SCORE),
                    verdict=_verdict_of(verdict.score),
                    reason=verdict.reason,
                )
                for verdict in passage_verdicts
            },
            usage=completion.usage,
        )


def _verdict_of(score: float) -> EvidenceVerdict:
    return "relevant" if score >= MINIMUM_RELEVANT_SCORE else "irrelevant"

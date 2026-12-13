from functools import partial
from typing import override

from pydantic import TypeAdapter, ValidationError

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.integrations.litellm.costs import reported_cost_usd
from ragson_sdk.integrations.litellm.error_translation import translated_litellm_errors
from ragson_sdk.integrations.litellm.retries import call_with_retries
from ragson_sdk.integrations.litellm.runtime import get_litellm
from ragson_sdk.integrations.litellm.schemas import (
    DEFAULT_RANDOM_SEED,
    LiteLLMCallArguments,
    RerankResultPayload,
)
from ragson_sdk.reranking.base import Reranker
from ragson_sdk.reranking.errors import (
    RerankingAuthenticationError,
    RerankingFailedError,
    RerankingRateLimitError,
    RerankResponseParseError,
)
from ragson_sdk.reranking.schemas import (
    PassageJudgment,
    PassageScoring,
    RerankerName,
    RerankRequest,
)
from ragson_sdk.tracing.base import TracingRuntime

rerank_results_adapter = TypeAdapter(list[RerankResultPayload])


class LiteLLMReranker(Reranker):
    name = RerankerName.PROVIDER

    def __init__(
        self,
        *,
        call_arguments: LiteLLMCallArguments,
        display_model_name: str,
        call_attempts: CallAttempts,
        random_seed: int = DEFAULT_RANDOM_SEED,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._call_arguments = call_arguments
        self._display_model_name = display_model_name
        self._call_attempts = call_attempts
        self._random_seed = random_seed

    @property
    @override
    def model_name(self) -> str:
        return self._display_model_name

    @override
    async def _score(self, request: RerankRequest) -> PassageScoring:
        litellm = get_litellm()
        with translated_litellm_errors(
            operation="rerank request",
            secret_values=self._call_arguments.secret_values,
            request_error_type=RerankingFailedError,
            rate_limit_error_type=RerankingRateLimitError,
            authentication_error_type=RerankingAuthenticationError,
        ):
            response = await call_with_retries(
                partial(
                    litellm.arerank,
                    model=self._call_arguments.model,
                    query=request.query,
                    documents=[chunk.search_text for chunk in request.chunks],
                    top_n=len(request.chunks),
                    return_documents=False,
                    num_retries=0,
                    **self._call_arguments.keyword_arguments,
                ),
                call_attempts=self._call_attempts,
                random_seed=self._random_seed,
            )
        usage = ModelUsage(
            cost_usd=reported_cost_usd(
                getattr(response, "_hidden_params", None), self._call_arguments.model
            ),
            calls=1,
        )
        try:
            rerank_results = rerank_results_adapter.validate_python(
                response.results or [], from_attributes=True
            )
        except ValidationError as error:
            raise RerankResponseParseError(
                f"rerank response unreadable: {error}", usage=usage
            ) from error
        usage = ModelUsage(
            cost_usd=reported_cost_usd(
                getattr(response, "_hidden_params", None), self._call_arguments.model
            )
        )
        scores_outside_unit_interval = [
            rerank_result.relevance_score
            for rerank_result in rerank_results
            if not 0.0 <= rerank_result.relevance_score <= 1.0
        ]
        if scores_outside_unit_interval:
            raise RerankResponseParseError(
                f"rerank scores outside [0, 1]: {scores_outside_unit_interval}", usage=usage
            )
        return PassageScoring(
            judgments={
                request.chunks[rerank_result.index].chunk_id: PassageJudgment(
                    score=rerank_result.relevance_score
                )
                for rerank_result in rerank_results
                if 0 <= rerank_result.index < len(request.chunks)
            },
            usage=usage,
        )

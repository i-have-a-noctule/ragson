from functools import partial
from typing import override

from pydantic import ValidationError

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.schemas import JsonObject, ModelPrice, ModelUsage
from ragson_sdk.decisions.base import DecisionModel
from ragson_sdk.decisions.errors import (
    DecisionAuthenticationError,
    DecisionInvalidAnswerError,
    DecisionPlanLimitError,
    DecisionRateLimitError,
    DecisionRequestError,
)
from ragson_sdk.decisions.schemas import (
    DecisionModelName,
    DecisionQuestion,
    DecisionRequest,
    DecisionResult,
)
from ragson_sdk.integrations.litellm.costs import completion_cost_usd, reported_token_count
from ragson_sdk.integrations.litellm.error_translation import translated_litellm_errors
from ragson_sdk.integrations.litellm.retries import call_with_retries
from ragson_sdk.integrations.litellm.runtime import get_litellm
from ragson_sdk.integrations.litellm.schemas import DEFAULT_RANDOM_SEED, LiteLLMCallArguments
from ragson_sdk.integrations.litellm.subscription_calls import translated_plan_limits
from ragson_sdk.tracing.base import TracingRuntime

DECISION_REQUEST_TIMEOUT_SECONDS = 30.0
NOUL_ANSWER_TYPE = "noul"
TIMEOUT_ARGUMENT = "timeout"


def _question_payload(question: DecisionQuestion) -> JsonObject:
    return {
        "type": NOUL_ANSWER_TYPE,
        "instructions": question.instructions,
        "criteria": dict(question.criteria),
    }


class LiteLLMDecisionModel(DecisionModel):
    name = DecisionModelName.LITELLM

    def __init__(
        self,
        *,
        call_arguments: LiteLLMCallArguments,
        display_model_name: str,
        call_attempts: CallAttempts,
        random_seed: int = DEFAULT_RANDOM_SEED,
        connection_price: ModelPrice | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._call_arguments = call_arguments
        self._display_model_name = display_model_name
        self._call_attempts = call_attempts
        self._random_seed = random_seed
        self._connection_price = connection_price

    @property
    @override
    def model_name(self) -> str:
        return self._display_model_name

    def _timeout_seconds(self) -> float:
        configured_timeout = self._call_arguments.keyword_arguments.get(
            TIMEOUT_ARGUMENT, DECISION_REQUEST_TIMEOUT_SECONDS
        )
        if not isinstance(configured_timeout, int | float):
            return DECISION_REQUEST_TIMEOUT_SECONDS
        return min(float(configured_timeout), DECISION_REQUEST_TIMEOUT_SECONDS)

    @override
    async def _decide(self, request: DecisionRequest) -> DecisionResult:
        litellm = get_litellm()
        with (
            translated_litellm_errors(
                operation="decision request",
                secret_values=self._call_arguments.secret_values,
                request_error_type=DecisionRequestError,
                rate_limit_error_type=DecisionRateLimitError,
                authentication_error_type=DecisionAuthenticationError,
            ),
            translated_plan_limits(self._call_arguments, error_type=DecisionPlanLimitError),
        ):
            response = await call_with_retries(
                partial(
                    litellm.asystemone,
                    model=self._call_arguments.model,
                    state=dict(request.context),
                    questions={
                        question.question_id: _question_payload(question)
                        for question in request.questions
                    },
                    num_retries=0,
                    **{
                        **self._call_arguments.keyword_arguments,
                        TIMEOUT_ARGUMENT: self._timeout_seconds(),
                    },
                ),
                call_attempts=self._call_attempts,
                random_seed=self._random_seed,
                subscription=self._call_arguments.subscription,
            )
        probabilities = {
            question_id: float(answer.noul)
            for question_id, answer in response.answers.items()
            if answer.type == NOUL_ANSWER_TYPE
        }
        usage = response.usage
        prompt_tokens = usage.input_tokens if usage else 0
        completion_tokens = usage.output_tokens if usage else 0
        # LiteLLM has two usage shapes: the cache counts sit in the details, or on the usage itself.
        cache_details = getattr(usage, "input_tokens_details", usage)
        model_usage = ModelUsage(
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            cost_usd=completion_cost_usd(
                response.hidden_params,
                self._call_arguments.model,
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                connection_price=self._connection_price,
                cache_read_tokens=reported_token_count(cache_details, "cached_tokens"),
                cache_write_tokens=reported_token_count(cache_details, "cache_write_tokens"),
            ),
            cost_is_estimated=self._call_arguments.subscription is not None,
            calls=1,
        )
        try:
            return DecisionResult(probabilities=probabilities, usage=model_usage)
        except ValidationError as error:
            raise DecisionInvalidAnswerError(
                f"decision model returned an invalid probability: {error.error_count()} errors"
            ) from error

import asyncio
import random
from typing import override

import httpx
from pydantic import SecretStr

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.redaction import redact_secrets
from ragson_sdk.core.schemas import JsonObject, ModelPrice, ModelUsage
from ragson_sdk.integrations.chatgpt_plan.event_stream import collected_response
from ragson_sdk.integrations.chatgpt_plan.failures import PlanFailure, plan_failure
from ragson_sdk.integrations.chatgpt_plan.request_body import responses_body
from ragson_sdk.integrations.chatgpt_plan.schemas import (
    OPENAI_API_BASE,
    CollectedResponse,
    ResponseUsage,
)
from ragson_sdk.integrations.chatgpt_plan.token_source import AccessTokenSource
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.language_models.errors import LanguageModelRequestError
from ragson_sdk.language_models.schemas import (
    CompletionRequest,
    CompletionResult,
    LanguageModelName,
)
from ragson_sdk.tracing.base import TracingRuntime

RESPONSES_PATH = "/responses"


class ChatGPTPlanLanguageModel(LanguageModel):
    """Answers with the ChatGPT subscription of a user, through the Responses API of OpenAI."""

    name = LanguageModelName.CHATGPT_PLAN

    def __init__(
        self,
        *,
        http_client: httpx.AsyncClient,
        tokens: AccessTokenSource,
        model: str,
        timeout_seconds: float,
        call_attempts: CallAttempts,
        api_price: ModelPrice | None,
        random_seed: int = 0,
        api_base: str = OPENAI_API_BASE,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._http_client = http_client
        self._tokens = tokens
        self._model = model
        self._timeout_seconds = timeout_seconds
        self._call_attempts = call_attempts
        self._api_price = api_price
        self._random_seed = random_seed
        self._responses_url = f"{api_base.rstrip('/')}{RESPONSES_PATH}"

    @property
    @override
    def model_name(self) -> str:
        return self._model

    @property
    @override
    def accepts_temperature(self) -> bool:
        return False

    @override
    async def _complete(self, request: CompletionRequest) -> CompletionResult:
        body = responses_body(self._model, request)
        # Parallel runs share one seed; the task id keeps their retries from lining up.
        jitter = random.Random(self._random_seed + id(asyncio.current_task()))
        token = await self._tokens.current()
        has_renewed = False
        attempt = 1
        while True:
            outcome = await self._attempt(body, token)
            if isinstance(outcome, CollectedResponse):
                return self._result(outcome)
            if outcome.is_unauthorized and not has_renewed:
                token = await self._tokens.renewed(rejected=token)
                has_renewed = True
                continue
            if not outcome.is_transient or attempt >= self._call_attempts.current():
                raise outcome.as_error(secrets=[token.get_secret_value()])
            await asyncio.sleep(outcome.wait_seconds(attempt, jitter))
            attempt += 1

    async def _attempt(self, body: JsonObject, token: SecretStr) -> CollectedResponse | PlanFailure:
        """One request. A failure comes back only when the plan did not pay for an answer."""
        secrets = [token.get_secret_value()]
        has_opened = False
        try:
            async with self._http_client.stream(
                "POST",
                self._responses_url,
                json=body,
                headers={"Authorization": f"Bearer {token.get_secret_value()}"},
                timeout=self._timeout_seconds,
            ) as response:
                if not response.is_success:
                    return await plan_failure(response)
                has_opened = True
                return await collected_response(response, secrets=secrets)
        except httpx.HTTPError as error:
            message = redact_secrets(str(error) or type(error).__name__, secrets)
            # The model can still be at work after a read timeout, and it uses the plan.
            may_have_answered = has_opened or isinstance(error, httpx.ReadTimeout)
            if may_have_answered:
                raise LanguageModelRequestError(
                    f"ChatGPT subscription request failed: {message}"
                ) from None
            return PlanFailure(message=message, lost_connection=True)

    def _result(self, collected: CollectedResponse) -> CompletionResult:
        usage = collected.usage or ResponseUsage()
        cost_usd = self._api_cost_usd(collected.usage)
        return CompletionResult(
            content=collected.text,
            tool_calls=collected.tool_calls,
            finish_reason=collected.finish_reason,
            usage=ModelUsage(
                prompt_tokens=usage.input_tokens,
                completion_tokens=usage.output_tokens,
                cached_prompt_tokens=usage.cached_input_tokens,
                cost_usd=cost_usd,
                cost_is_estimated=cost_usd is not None,
                calls=1,
            ),
        )

    def _api_cost_usd(self, usage: ResponseUsage | None) -> float | None:
        if usage is None or self._api_price is None:
            return None
        return self._api_price.cost_usd(
            prompt_tokens=usage.input_tokens,
            completion_tokens=usage.output_tokens,
            cache_read_tokens=usage.cached_input_tokens,
        )

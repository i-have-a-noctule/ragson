import random
import time
from http import HTTPStatus
from typing import override

import httpx
from pydantic import SecretStr, ValidationError

from rag_sdk.core.backoff import wait_seconds_before_retry
from rag_sdk.core.call_attempts import CallAttempts
from rag_sdk.core.ranking import unit_interval
from rag_sdk.core.redaction import redact_secrets
from rag_sdk.core.retry_after import retry_after_seconds_from
from rag_sdk.core.schemas import JsonObject, ModelUsage
from rag_sdk.integrations.vercel_ai_gateway.schemas import VercelAIGatewayRerankResponse
from rag_sdk.reranking.base import Reranker
from rag_sdk.reranking.errors import (
    RerankingAuthenticationError,
    RerankingFailedError,
    RerankingRateLimitError,
    RerankResponseParseError,
)
from rag_sdk.reranking.schemas import PassageJudgment, PassageScoring, RerankerName, RerankRequest
from rag_sdk.tracing.base import TracingRuntime

VERCEL_AI_GATEWAY_API_BASE = "https://ai-gateway.vercel.sh/v1"
OPENAI_COMPATIBLE_VERSION_PATH = "/v1"
COHERE_COMPATIBLE_RERANK_PATH = "/v2/rerank"
AUTHENTICATION_FAILURES = frozenset({HTTPStatus.UNAUTHORIZED, HTTPStatus.FORBIDDEN})


def rerank_url(api_base: str) -> str:
    gateway_origin = api_base.rstrip("/").removesuffix(OPENAI_COMPATIBLE_VERSION_PATH)
    return f"{gateway_origin}{COHERE_COMPATIBLE_RERANK_PATH}"


def _is_transient(status_code: int) -> bool:
    return (
        status_code == HTTPStatus.TOO_MANY_REQUESTS
        or status_code >= HTTPStatus.INTERNAL_SERVER_ERROR
    )


def _response_wait_seconds(response: httpx.Response, attempt: int, jitter: random.Random) -> float:
    return wait_seconds_before_retry(
        requested_wait_seconds=retry_after_seconds_from(response.headers),
        is_rate_limited=response.status_code == HTTPStatus.TOO_MANY_REQUESTS,
        attempt=attempt,
        jitter=jitter,
    )


class VercelAIGatewayReranker(Reranker):
    name = RerankerName.PROVIDER

    def __init__(
        self,
        *,
        api_key: SecretStr,
        model: str,
        timeout_seconds: float,
        call_attempts: CallAttempts,
        api_base: str = VERCEL_AI_GATEWAY_API_BASE,
        random_seed: int = 0,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._api_key = api_key
        self._model = model
        self._timeout_seconds = timeout_seconds
        self._call_attempts = call_attempts
        self._rerank_url = rerank_url(api_base)
        self._random_seed = random_seed

    @property
    @override
    def model_name(self) -> str:
        return self._model

    @override
    def _score(self, request: RerankRequest) -> PassageScoring:
        response = self._post_with_retries(
            {
                "model": self._model,
                "query": request.query,
                "documents": [chunk.text for chunk in request.chunks],
                "top_n": len(request.chunks),
            }
        )
        try:
            ranking = VercelAIGatewayRerankResponse.model_validate_json(response.content)
        except ValidationError as error:
            raise RerankResponseParseError(
                f"rerank response unreadable: {error}", usage=ModelUsage()
            ) from error
        return PassageScoring(
            judgments={
                request.chunks[result.index].chunk_id: PassageJudgment(
                    score=unit_interval(result.relevance_score)
                )
                for result in ranking.results
                if 0 <= result.index < len(request.chunks)
            },
            usage=ModelUsage(),
        )

    def _post_with_retries(self, payload: JsonObject) -> httpx.Response:
        jitter = random.Random(self._random_seed)
        response = self._post(payload)
        for attempt in range(1, self._call_attempts.current()):
            if response.is_success or not _is_transient(response.status_code):
                break
            time.sleep(_response_wait_seconds(response, attempt, jitter))
            response = self._post(payload)
        if response.status_code in AUTHENTICATION_FAILURES:
            raise RerankingAuthenticationError(self._failure_message(response))
        if response.status_code == HTTPStatus.TOO_MANY_REQUESTS:
            raise RerankingRateLimitError(self._failure_message(response))
        if not response.is_success:
            raise RerankingFailedError(self._failure_message(response))
        return response

    def _post(self, payload: JsonObject) -> httpx.Response:
        try:
            return httpx.post(
                self._rerank_url,
                json=payload,
                headers={"Authorization": f"Bearer {self._api_key.get_secret_value()}"},
                timeout=self._timeout_seconds,
            )
        except httpx.HTTPError as error:
            raise RerankingFailedError(self._redacted(f"rerank request failed: {error}")) from error

    def _failure_message(self, response: httpx.Response) -> str:
        return self._redacted(f"rerank request failed ({response.status_code}): {response.text}")

    def _redacted(self, message: str) -> str:
        return redact_secrets(message, [self._api_key.get_secret_value()])

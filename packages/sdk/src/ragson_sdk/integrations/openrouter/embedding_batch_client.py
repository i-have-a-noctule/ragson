import asyncio
import json
import random
from collections.abc import AsyncGenerator
from http import HTTPStatus
from typing import ClassVar, override

import httpx
from pydantic import BaseModel, SecretStr, ValidationError

from ragson_sdk.core.backoff import response_wait_seconds
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.redaction import redact_secrets
from ragson_sdk.core.schemas import JsonObject, ModelUsage
from ragson_sdk.embedding_batches.base import EmbeddingBatchClient
from ragson_sdk.embedding_batches.errors import (
    EmbeddingBatchAuthenticationError,
    EmbeddingBatchError,
    EmbeddingBatchFailedError,
    EmbeddingBatchRateLimitError,
    EmbeddingBatchRejectedError,
    EmbeddingBatchUnavailableError,
)
from ragson_sdk.embedding_batches.openai_batch_format import (
    COMPLETION_WINDOW,
    EMBEDDINGS_ENDPOINT,
    provider_state,
    read_rows,
    request_bodies,
)
from ragson_sdk.embedding_batches.schemas import (
    EmbeddingBatchClientName,
    EmbeddingBatchHandle,
    EmbeddingBatchPage,
    EmbeddingBatchStatus,
    EmbeddingBatchSubmission,
)
from ragson_sdk.integrations.openrouter.retries import is_transient
from ragson_sdk.integrations.openrouter.schemas import OpenRouterBatch, OpenRouterBatchResultsPage
from ragson_sdk.tracing.base import TracingRuntime

OPENROUTER_API_BASE = "https://openrouter.ai/api/v1"
BATCHES_PATH = "/batches"
# A row is one request of many texts, so a page of few rows still holds thousands of vectors.
RESULTS_PAGE_SIZE = 32
JSON_CONTENT_TYPE = "application/json"
OPENROUTER_MAX_ITEMS_PER_BATCH = 50_000
AUTHENTICATION_FAILURES = frozenset({HTTPStatus.UNAUTHORIZED, HTTPStatus.FORBIDDEN})


class OpenRouterEmbeddingBatchClient(EmbeddingBatchClient):
    name: ClassVar[EmbeddingBatchClientName] = EmbeddingBatchClientName.OPENROUTER
    max_items_per_batch: ClassVar[int] = OPENROUTER_MAX_ITEMS_PER_BATCH

    def __init__(
        self,
        *,
        http_client: httpx.AsyncClient,
        api_key: SecretStr,
        model: str,
        texts_per_request: int,
        timeout_seconds: float,
        call_attempts: CallAttempts,
        api_base: str = OPENROUTER_API_BASE,
        random_seed: int = 0,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._http_client = http_client
        self._api_key = api_key
        self._model = model
        self._texts_per_request = texts_per_request
        self._timeout_seconds = timeout_seconds
        self._call_attempts = call_attempts
        self._batches_url = f"{api_base.rstrip('/')}{BATCHES_PATH}"
        self._random_seed = random_seed

    @property
    @override
    def model_name(self) -> str:
        return self._model

    @override
    async def _submit(self, request: EmbeddingBatchSubmission) -> EmbeddingBatchHandle:
        payload = await run_blocking(BlockingPool.FILES_AND_CPU, self._submit_payload, request)
        # One attempt only: a retry after a lost response can create a second paid batch.
        response = await self._send(
            "POST", self._batches_url, content=payload, retries_failures=False
        )
        if response.status_code == HTTPStatus.TOO_MANY_REQUESTS:
            raise EmbeddingBatchRateLimitError(self._failure_message("submit", response))
        self._raise_for_failure("submit", response, failure_type=EmbeddingBatchRejectedError)
        batch = self._parsed(OpenRouterBatch, response, failure_type=EmbeddingBatchRejectedError)
        return EmbeddingBatchHandle(
            batch_id=batch.id,
            client=self.name,
            model=self._model,
            item_ids=tuple(item.item_id for item in request.items),
            items_per_request=self._texts_per_request,
        )

    def _submit_payload(self, request: EmbeddingBatchSubmission) -> bytes:
        payload: JsonObject = {
            "endpoint": EMBEDDINGS_ENDPOINT,
            "model": self._model,
            "completion_window": COMPLETION_WINDOW,
            "requests": [
                {"custom_id": custom_id, "body": body}
                for custom_id, body in request_bodies(
                    request.items, model=self._model, items_per_request=self._texts_per_request
                )
            ],
        }
        return json.dumps(payload).encode()

    @override
    async def _poll(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchStatus:
        item_count = len(handle.item_ids)
        response = await self._send("GET", self._batch_url(handle))
        if response.status_code == HTTPStatus.GONE:
            return EmbeddingBatchStatus(
                state="expired", total=item_count, reason="the batch results expired"
            )
        batch = self._batch(response)
        completed_requests = batch.request_counts.completed if batch.request_counts else 0
        return EmbeddingBatchStatus(
            state=provider_state(batch.status),
            done=min(completed_requests * handle.items_per_request, item_count),
            total=item_count,
            reason=batch.error.message if batch.error else None,
        )

    @override
    async def _outcome_pages(
        self, handle: EmbeddingBatchHandle
    ) -> AsyncGenerator[EmbeddingBatchPage]:
        cursor: str | None = None
        has_more_pages = True
        while has_more_pages:
            params: dict[str, str | int] = {"limit": RESULTS_PAGE_SIZE}
            if cursor is not None:
                params["cursor"] = cursor
            response = await self._send("GET", f"{self._batch_url(handle)}/results", params=params)
            self._raise_for_failure("results", response, failure_type=EmbeddingBatchFailedError)
            page, outcomes = await run_blocking(
                BlockingPool.FILES_AND_CPU, self._read_page, handle, response
            )
            yield outcomes
            cursor = page.next_cursor
            has_more_pages = page.has_more and cursor is not None

    def _read_page(
        self, handle: EmbeddingBatchHandle, response: httpx.Response
    ) -> tuple[OpenRouterBatchResultsPage, EmbeddingBatchPage]:
        page = self._parsed(
            OpenRouterBatchResultsPage, response, failure_type=EmbeddingBatchFailedError
        )
        return page, read_rows(handle, page.data)

    @override
    async def _usage(self, handle: EmbeddingBatchHandle, prompt_tokens: int) -> ModelUsage:
        batch = self._batch(await self._send("GET", self._batch_url(handle)))
        return ModelUsage(
            prompt_tokens=prompt_tokens,
            cost_usd=batch.usage.cost if batch.usage else None,
            calls=1,
        )

    def _batch(self, response: httpx.Response) -> OpenRouterBatch:
        self._raise_for_failure("status", response, failure_type=EmbeddingBatchFailedError)
        return self._parsed(OpenRouterBatch, response, failure_type=EmbeddingBatchFailedError)

    def _batch_url(self, handle: EmbeddingBatchHandle) -> str:
        return f"{self._batches_url}/{handle.batch_id}"

    async def _send(
        self,
        method: str,
        url: str,
        *,
        content: bytes | None = None,
        params: dict[str, str | int] | None = None,
        retries_failures: bool = True,
    ) -> httpx.Response:
        jitter = random.Random(self._random_seed)
        response = await self._send_once(method, url, content=content, params=params)
        attempts = self._call_attempts.current() if retries_failures else 1
        for attempt in range(1, attempts):
            if response.is_success or not is_transient(response.status_code):
                break
            await asyncio.sleep(
                response_wait_seconds(
                    status_code=response.status_code,
                    headers=response.headers,
                    attempt=attempt,
                    jitter=jitter,
                )
            )
            response = await self._send_once(method, url, content=content, params=params)
        return response

    async def _send_once(
        self,
        method: str,
        url: str,
        *,
        content: bytes | None,
        params: dict[str, str | int] | None,
    ) -> httpx.Response:
        try:
            return await self._http_client.request(
                method,
                url,
                content=content,
                params=params,
                headers={
                    "Authorization": f"Bearer {self._api_key.get_secret_value()}",
                    "Content-Type": JSON_CONTENT_TYPE,
                },
                timeout=self._timeout_seconds,
            )
        except httpx.HTTPError as error:
            failure_type = (
                EmbeddingBatchRejectedError if method == "POST" else EmbeddingBatchUnavailableError
            )
            raise failure_type(self._redacted(f"embedding batch request failed: {error}")) from None

    def _raise_for_failure(
        self, operation: str, response: httpx.Response, *, failure_type: type[EmbeddingBatchError]
    ) -> None:
        if response.status_code in AUTHENTICATION_FAILURES:
            raise EmbeddingBatchAuthenticationError(self._failure_message(operation, response))
        is_read_still_failing = failure_type is EmbeddingBatchFailedError and is_transient(
            response.status_code
        )
        if is_read_still_failing:
            raise EmbeddingBatchUnavailableError(self._failure_message(operation, response))
        if not response.is_success:
            raise failure_type(self._failure_message(operation, response))

    def _parsed[PayloadT: BaseModel](
        self,
        payload_type: type[PayloadT],
        response: httpx.Response,
        *,
        failure_type: type[EmbeddingBatchError],
    ) -> PayloadT:
        try:
            return payload_type.model_validate_json(response.content)
        except ValidationError as error:
            raise failure_type(f"embedding batch response unreadable: {error}") from None

    def _failure_message(self, operation: str, response: httpx.Response) -> str:
        return self._redacted(
            f"embedding batch {operation} failed ({response.status_code}): {response.text}"
        )

    def _redacted(self, message: str) -> str:
        return redact_secrets(message, [self._api_key.get_secret_value()])

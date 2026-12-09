import random
import time
from http import HTTPStatus
from typing import ClassVar, override

import httpx
from pydantic import BaseModel, SecretStr, ValidationError

from rag_sdk.core.redaction import redact_secrets
from rag_sdk.core.retry_after import retry_after_seconds_from
from rag_sdk.core.schemas import JsonObject, ModelUsage
from rag_sdk.embedding_batches.base import EmbeddingBatchClient
from rag_sdk.embedding_batches.errors import (
    EmbeddingBatchAuthenticationError,
    EmbeddingBatchError,
    EmbeddingBatchFailedError,
    EmbeddingBatchRateLimitError,
    EmbeddingBatchRejectedError,
    EmbeddingBatchUnavailableError,
)
from rag_sdk.embedding_batches.openai_batch_format import (
    COMPLETION_WINDOW,
    EMBEDDINGS_ENDPOINT,
    ResultRow,
    provider_state,
    read_rows,
    request_bodies,
)
from rag_sdk.embedding_batches.schemas import (
    EmbeddingBatchClientName,
    EmbeddingBatchHandle,
    EmbeddingBatchOutcome,
    EmbeddingBatchStatus,
    EmbeddingBatchSubmission,
)
from rag_sdk.integrations.openrouter.retries import backoff_seconds, is_transient
from rag_sdk.integrations.openrouter.schemas import OpenRouterBatch, OpenRouterBatchResultsPage
from rag_sdk.tracing.base import TracingRuntime

OPENROUTER_API_BASE = "https://openrouter.ai/api/v1"
BATCHES_PATH = "/batches"
RESULTS_PAGE_SIZE = 1000
OPENROUTER_MAX_ITEMS_PER_BATCH = 50_000
AUTHENTICATION_FAILURES = frozenset({HTTPStatus.UNAUTHORIZED, HTTPStatus.FORBIDDEN})


class OpenRouterEmbeddingBatchClient(EmbeddingBatchClient):
    name: ClassVar[EmbeddingBatchClientName] = EmbeddingBatchClientName.OPENROUTER
    max_items_per_batch: ClassVar[int] = OPENROUTER_MAX_ITEMS_PER_BATCH

    def __init__(
        self,
        *,
        api_key: SecretStr,
        model: str,
        texts_per_request: int,
        timeout_seconds: float,
        max_attempts: int,
        api_base: str = OPENROUTER_API_BASE,
        random_seed: int = 0,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._api_key = api_key
        self._model = model
        self._texts_per_request = texts_per_request
        self._timeout_seconds = timeout_seconds
        self._max_attempts = max_attempts
        self._batches_url = f"{api_base.rstrip('/')}{BATCHES_PATH}"
        self._random_seed = random_seed

    @property
    @override
    def model_name(self) -> str:
        return self._model

    @override
    def _submit(self, request: EmbeddingBatchSubmission) -> EmbeddingBatchHandle:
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
        # One attempt only: a retry after a lost response can create a second paid batch.
        response = self._send("POST", self._batches_url, json=payload, max_attempts=1)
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

    @override
    def _poll(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchStatus:
        item_count = len(handle.item_ids)
        response = self._send("GET", self._batch_url(handle))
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
    def _outcome(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchOutcome:
        batch = self._batch(self._send("GET", self._batch_url(handle)))
        read = read_rows(handle, self._result_rows(handle))
        return EmbeddingBatchOutcome(
            vectors=read.vectors,
            failed_item_ids=read.failed_item_ids,
            usage=ModelUsage(
                prompt_tokens=read.prompt_tokens,
                cost_usd=batch.usage.cost if batch.usage else None,
            ),
        )

    def _result_rows(self, handle: EmbeddingBatchHandle) -> list[ResultRow]:
        rows: list[ResultRow] = []
        cursor: str | None = None
        has_more_pages = True
        while has_more_pages:
            params: dict[str, str | int] = {"limit": RESULTS_PAGE_SIZE}
            if cursor is not None:
                params["cursor"] = cursor
            response = self._send("GET", f"{self._batch_url(handle)}/results", params=params)
            self._raise_for_failure("results", response, failure_type=EmbeddingBatchFailedError)
            page = self._parsed(
                OpenRouterBatchResultsPage, response, failure_type=EmbeddingBatchFailedError
            )
            rows.extend(page.data)
            cursor = page.next_cursor
            has_more_pages = page.has_more and cursor is not None
        return rows

    def _batch(self, response: httpx.Response) -> OpenRouterBatch:
        self._raise_for_failure("status", response, failure_type=EmbeddingBatchFailedError)
        return self._parsed(OpenRouterBatch, response, failure_type=EmbeddingBatchFailedError)

    def _batch_url(self, handle: EmbeddingBatchHandle) -> str:
        return f"{self._batches_url}/{handle.batch_id}"

    def _send(
        self,
        method: str,
        url: str,
        *,
        json: JsonObject | None = None,
        params: dict[str, str | int] | None = None,
        max_attempts: int | None = None,
    ) -> httpx.Response:
        jitter = random.Random(self._random_seed)
        response = self._send_once(method, url, json=json, params=params)
        for attempt in range(1, max_attempts or self._max_attempts):
            if response.is_success or not is_transient(response.status_code):
                break
            requested_wait_seconds = retry_after_seconds_from(response.headers)
            time.sleep(
                requested_wait_seconds
                if requested_wait_seconds is not None
                else backoff_seconds(attempt, jitter)
            )
            response = self._send_once(method, url, json=json, params=params)
        return response

    def _send_once(
        self,
        method: str,
        url: str,
        *,
        json: JsonObject | None,
        params: dict[str, str | int] | None,
    ) -> httpx.Response:
        try:
            return httpx.request(
                method,
                url,
                json=json,
                params=params,
                headers={"Authorization": f"Bearer {self._api_key.get_secret_value()}"},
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

import json
from collections.abc import Callable
from contextlib import AbstractContextManager
from functools import partial
from typing import ClassVar, Literal, override

from openai.types import Batch
from openai.types.batch import Errors
from pydantic import ValidationError

from rag_sdk.core.schemas import ModelUsage
from rag_sdk.embedding_batches.base import EmbeddingBatchClient
from rag_sdk.embedding_batches.errors import (
    EmbeddingBatchAuthenticationError,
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
from rag_sdk.integrations.litellm.costs import batch_input_cost_per_token
from rag_sdk.integrations.litellm.error_translation import translated_litellm_errors
from rag_sdk.integrations.litellm.retries import call_with_retries
from rag_sdk.integrations.litellm.runtime import get_litellm
from rag_sdk.integrations.litellm.schemas import DEFAULT_RANDOM_SEED, LiteLLMCallArguments
from rag_sdk.tracing.base import TracingRuntime

BatchProvider = Literal["openai", "azure"]
INPUT_FILE_NAME = "embedding-batch.jsonl"
INPUT_FILE_PURPOSE = "batch"
INPUT_FILE_ID_KEY = "input_file_id"
REQUEST_METHOD = "POST"
OPENAI_MAX_REQUESTS_PER_BATCH = 50_000


class LiteLLMEmbeddingBatchClient(EmbeddingBatchClient):
    name: ClassVar[EmbeddingBatchClientName] = EmbeddingBatchClientName.LITELLM
    max_items_per_batch: ClassVar[int] = OPENAI_MAX_REQUESTS_PER_BATCH

    def __init__(
        self,
        *,
        call_arguments: LiteLLMCallArguments,
        display_model_name: str,
        batch_provider: BatchProvider,
        texts_per_request: int,
        max_attempts: int,
        random_seed: int = DEFAULT_RANDOM_SEED,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._call_arguments = call_arguments
        self._display_model_name = display_model_name
        self._batch_provider: BatchProvider = batch_provider
        self._texts_per_request = texts_per_request
        self._max_attempts = max_attempts
        self._random_seed = random_seed

    @property
    @override
    def model_name(self) -> str:
        return self._display_model_name

    @property
    def _provider_model(self) -> str:
        return self._call_arguments.model.removeprefix(f"{self._batch_provider}/")

    @override
    def _submit(self, request: EmbeddingBatchSubmission) -> EmbeddingBatchHandle:
        litellm = get_litellm()
        input_lines = [
            json.dumps(
                {
                    "custom_id": custom_id,
                    "method": REQUEST_METHOD,
                    "url": EMBEDDINGS_ENDPOINT,
                    "body": body,
                }
            )
            for custom_id, body in request_bodies(
                request.items,
                model=self._provider_model,
                items_per_request=self._texts_per_request,
            )
        ]
        with translated_litellm_errors(
            operation="embedding batch submit",
            secret_values=self._call_arguments.secret_values,
            request_error_type=EmbeddingBatchRejectedError,
            rate_limit_error_type=EmbeddingBatchRateLimitError,
            authentication_error_type=EmbeddingBatchAuthenticationError,
        ):
            input_file = self._with_retries(
                partial(
                    litellm.create_file,
                    file=(INPUT_FILE_NAME, "\n".join(input_lines).encode()),
                    purpose=INPUT_FILE_PURPOSE,
                    custom_llm_provider=self._batch_provider,
                    **self._call_arguments.keyword_arguments,
                )
            )
            # One attempt only: a retry after a lost response can create a second paid batch.
            batch = litellm.create_batch(
                completion_window=COMPLETION_WINDOW,
                endpoint=EMBEDDINGS_ENDPOINT,
                input_file_id=input_file.id,
                custom_llm_provider=self._batch_provider,
                **self._call_arguments.keyword_arguments,
            )
        return EmbeddingBatchHandle(
            batch_id=batch.id,
            client=self.name,
            model=self._display_model_name,
            item_ids=tuple(item.item_id for item in request.items),
            items_per_request=self._texts_per_request,
            provider_data={INPUT_FILE_ID_KEY: input_file.id},
        )

    @override
    def _poll(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchStatus:
        batch = self._retrieve_batch(handle)
        item_count = len(handle.item_ids)
        completed_requests = batch.request_counts.completed if batch.request_counts else 0
        return EmbeddingBatchStatus(
            state=provider_state(batch.status),
            done=min(completed_requests * handle.items_per_request, item_count),
            total=item_count,
            reason=_batch_error_reason(batch.errors),
        )

    @override
    def _outcome(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchOutcome:
        batch = self._retrieve_batch(handle)
        rows = self._result_rows(batch.output_file_id) if batch.output_file_id else []
        read = read_rows(handle, rows)
        price_per_token = batch_input_cost_per_token(self._call_arguments.model)
        return EmbeddingBatchOutcome(
            vectors=read.vectors,
            failed_item_ids=read.failed_item_ids,
            usage=ModelUsage(
                prompt_tokens=read.prompt_tokens,
                cost_usd=(
                    read.prompt_tokens * price_per_token if price_per_token is not None else None
                ),
            ),
        )

    def _retrieve_batch(self, handle: EmbeddingBatchHandle) -> Batch:
        litellm = get_litellm()
        with self._read_errors("embedding batch status"):
            return self._with_retries(
                partial(
                    litellm.retrieve_batch,
                    batch_id=handle.batch_id,
                    custom_llm_provider=self._batch_provider,
                    **self._call_arguments.keyword_arguments,
                )
            )

    def _result_rows(self, output_file_id: str) -> list[ResultRow]:
        litellm = get_litellm()
        with self._read_errors("embedding batch results"):
            content = self._with_retries(
                partial(
                    litellm.file_content,
                    file_id=output_file_id,
                    custom_llm_provider=self._batch_provider,
                    **self._call_arguments.keyword_arguments,
                )
            )
        output_lines = [line for line in content.content.decode().splitlines() if line.strip()]
        try:
            return [ResultRow.model_validate_json(line) for line in output_lines]
        except ValidationError as error:
            raise EmbeddingBatchFailedError(
                f"embedding batch results unreadable: {error}"
            ) from None

    def _read_errors(self, operation: str) -> AbstractContextManager[None]:
        return translated_litellm_errors(
            operation=operation,
            secret_values=self._call_arguments.secret_values,
            request_error_type=EmbeddingBatchUnavailableError,
            rate_limit_error_type=EmbeddingBatchUnavailableError,
            authentication_error_type=EmbeddingBatchAuthenticationError,
        )

    def _with_retries[ResultT](self, operation: Callable[[], ResultT]) -> ResultT:
        return call_with_retries(
            operation, max_attempts=self._max_attempts, random_seed=self._random_seed
        )


def _batch_error_reason(errors: Errors | None) -> str | None:
    reported_errors = errors.data if errors and errors.data else []
    messages = [error.message for error in reported_errors if error.message]
    return "; ".join(messages) or None

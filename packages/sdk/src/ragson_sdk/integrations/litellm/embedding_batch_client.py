import json
from collections.abc import AsyncGenerator, AsyncIterable, Awaitable, Callable
from contextlib import AbstractContextManager, aclosing
from functools import partial
from typing import ClassVar, Literal, override

from openai.types import Batch
from openai.types.batch import Errors
from pydantic import ValidationError

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.embedding_batches.base import EmbeddingBatchClient
from ragson_sdk.embedding_batches.errors import (
    EmbeddingBatchAuthenticationError,
    EmbeddingBatchFailedError,
    EmbeddingBatchRateLimitError,
    EmbeddingBatchRejectedError,
    EmbeddingBatchUnavailableError,
)
from ragson_sdk.embedding_batches.openai_batch_format import (
    COMPLETION_WINDOW,
    EMBEDDINGS_ENDPOINT,
    ResultRow,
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
from ragson_sdk.integrations.litellm.costs import batch_input_cost_per_token
from ragson_sdk.integrations.litellm.error_translation import translated_litellm_errors
from ragson_sdk.integrations.litellm.retries import call_with_retries
from ragson_sdk.integrations.litellm.runtime import get_litellm
from ragson_sdk.integrations.litellm.schemas import DEFAULT_RANDOM_SEED, LiteLLMCallArguments
from ragson_sdk.tracing.base import TracingRuntime

BatchProvider = Literal["openai", "azure"]
INPUT_FILE_NAME = "embedding-batch.jsonl"
INPUT_FILE_PURPOSE = "batch"
INPUT_FILE_ID_KEY = "input_file_id"
REQUEST_METHOD = "POST"
OPENAI_MAX_REQUESTS_PER_BATCH = 50_000
RESULT_PAGE_VECTORS = 1024
STREAM_ITERATOR_ATTRIBUTE = "stream_iterator"
LINE_SEPARATOR = b"\n"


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
        call_attempts: CallAttempts,
        random_seed: int = DEFAULT_RANDOM_SEED,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._call_arguments = call_arguments
        self._display_model_name = display_model_name
        self._batch_provider: BatchProvider = batch_provider
        self._texts_per_request = texts_per_request
        self._call_attempts = call_attempts
        self._random_seed = random_seed

    @property
    @override
    def model_name(self) -> str:
        return self._display_model_name

    @property
    def _provider_model(self) -> str:
        return self._call_arguments.model.removeprefix(f"{self._batch_provider}/")

    def _input_content(self, request: EmbeddingBatchSubmission) -> bytes:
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
        return "\n".join(input_lines).encode()

    @override
    async def _submit(self, request: EmbeddingBatchSubmission) -> EmbeddingBatchHandle:
        litellm = get_litellm()
        input_content = await run_blocking(BlockingPool.FILES_AND_CPU, self._input_content, request)
        with translated_litellm_errors(
            operation="embedding batch submit",
            secret_values=self._call_arguments.secret_values,
            request_error_type=EmbeddingBatchRejectedError,
            rate_limit_error_type=EmbeddingBatchRateLimitError,
            authentication_error_type=EmbeddingBatchAuthenticationError,
        ):
            input_file = await self._with_retries(
                partial(
                    litellm.acreate_file,
                    file=(INPUT_FILE_NAME, input_content),
                    purpose=INPUT_FILE_PURPOSE,
                    custom_llm_provider=self._batch_provider,
                    max_retries=0,
                    **self._call_arguments.keyword_arguments,
                )
            )
            # One attempt only: a retry after a lost response can create a second paid batch, and
            # the OpenAI client retries twice by default.
            batch = await litellm.acreate_batch(
                max_retries=0,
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
    async def _poll(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchStatus:
        batch = await self._retrieve_batch(handle)
        item_count = len(handle.item_ids)
        completed_requests = batch.request_counts.completed if batch.request_counts else 0
        return EmbeddingBatchStatus(
            state=provider_state(batch.status),
            done=min(completed_requests * handle.items_per_request, item_count),
            total=item_count,
            reason=_batch_error_reason(batch.errors),
        )

    @override
    async def _outcome_pages(
        self, handle: EmbeddingBatchHandle
    ) -> AsyncGenerator[EmbeddingBatchPage]:
        output_file_id = (await self._retrieve_batch(handle)).output_file_id
        if output_file_id is None:
            return
        page_rows: list[ResultRow] = []
        page_vector_count = 0
        async with aclosing(self._result_rows(output_file_id)) as rows:
            async for row in rows:
                page_rows.append(row)
                page_vector_count += _vector_count(row)
                if page_vector_count >= RESULT_PAGE_VECTORS:
                    yield read_rows(handle, page_rows)
                    page_rows = []
                    page_vector_count = 0
        if page_rows:
            yield read_rows(handle, page_rows)

    @override
    async def _usage(self, handle: EmbeddingBatchHandle, prompt_tokens: int) -> ModelUsage:
        price_per_token = batch_input_cost_per_token(self._call_arguments.model)
        return ModelUsage(
            prompt_tokens=prompt_tokens,
            cost_usd=prompt_tokens * price_per_token if price_per_token is not None else None,
            calls=1,
        )

    async def _retrieve_batch(self, handle: EmbeddingBatchHandle) -> Batch:
        litellm = get_litellm()
        with self._read_errors("embedding batch status"):
            return await self._with_retries(
                partial(
                    litellm.aretrieve_batch,
                    batch_id=handle.batch_id,
                    custom_llm_provider=self._batch_provider,
                    max_retries=0,
                    **self._call_arguments.keyword_arguments,
                )
            )

    async def _result_rows(self, output_file_id: str) -> AsyncGenerator[ResultRow]:
        litellm = get_litellm()
        with self._read_errors("embedding batch results"):
            content = await self._with_retries(
                partial(
                    litellm.afile_content,
                    file_id=output_file_id,
                    custom_llm_provider=self._batch_provider,
                    max_retries=0,
                    stream=True,
                    **self._call_arguments.keyword_arguments,
                )
            )
            # litellm streams OpenAI files; for Azure it returns the whole file instead.
            byte_chunks: AsyncGenerator[bytes] = getattr(
                content, STREAM_ITERATOR_ATTRIBUTE, None
            ) or _whole_file(content.content)
            async with aclosing(byte_chunks), aclosing(_lines(byte_chunks)) as lines:
                async for line in lines:
                    try:
                        yield ResultRow.model_validate_json(line)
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

    async def _with_retries[ResultT](self, operation: Callable[[], Awaitable[ResultT]]) -> ResultT:
        return await call_with_retries(
            operation, call_attempts=self._call_attempts, random_seed=self._random_seed
        )


def _vector_count(row: ResultRow) -> int:
    body = row.response.body if row.response else None
    return len(body.data) if body else 0


async def _whole_file(content: bytes) -> AsyncGenerator[bytes]:
    yield content


async def _lines(byte_chunks: AsyncIterable[bytes]) -> AsyncGenerator[bytes]:
    pending = b""
    async for byte_chunk in byte_chunks:
        pending += byte_chunk
        *complete_lines, pending = pending.split(LINE_SEPARATOR)
        for line in complete_lines:
            if line.strip():
                yield line
    if pending.strip():
        yield pending


def _batch_error_reason(errors: Errors | None) -> str | None:
    reported_errors = errors.data if errors and errors.data else []
    messages = [error.message for error in reported_errors if error.message]
    return "; ".join(messages) or None

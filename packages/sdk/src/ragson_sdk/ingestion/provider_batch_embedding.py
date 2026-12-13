import asyncio
import hashlib
from collections.abc import AsyncGenerator, Sequence
from contextlib import aclosing

from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.core.batching import batched
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.cancellation import finish_before_cancel, is_set_within
from ragson_sdk.core.logging import get_logger
from ragson_sdk.core.progress import ProgressListener, ProgressUpdate
from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.embedding_batches.base import EmbeddingBatchClient
from ragson_sdk.embedding_batches.errors import (
    EmbeddingBatchFailedError,
    EmbeddingBatchRejectedError,
    EmbeddingBatchUnavailableError,
)
from ragson_sdk.embedding_batches.schemas import (
    EmbeddingBatchHandle,
    EmbeddingBatchItem,
    EmbeddingBatchPage,
    EmbeddingBatchStatus,
    EmbeddingBatchSubmission,
)
from ragson_sdk.ingestion.checkpoints import EmbeddingBatchCheckpoints
from ragson_sdk.ingestion.errors import IngestionInterruptedError
from ragson_sdk.ingestion.schemas import (
    INGESTION_STEP_EMBEDDING_BATCH,
    EmbeddingBatchCheckpoint,
    FinishedBatches,
)

logger = get_logger(__name__)

CHUNK_DIGEST_SEPARATOR = b"\x00"
MAXIMUM_CONSECUTIVE_POLL_FAILURES = 20


def chunk_digest(chunks: Sequence[Chunk]) -> str:
    digest = hashlib.sha256()
    for chunk in chunks:
        digest.update(chunk.chunk_id.encode())
        digest.update(CHUNK_DIGEST_SEPARATOR)
        digest.update(chunk.search_text.encode())
        digest.update(CHUNK_DIGEST_SEPARATOR)
    return digest.hexdigest()


def _open_status(handle: EmbeddingBatchHandle) -> EmbeddingBatchStatus:
    return EmbeddingBatchStatus(state="in_progress", total=len(handle.item_ids))


def _ended_reason(status: EmbeddingBatchStatus) -> str:
    return status.reason or f"the batch ended {status.state}"


def _submission(chunks: Sequence[Chunk]) -> EmbeddingBatchSubmission:
    return EmbeddingBatchSubmission(
        items=tuple(
            EmbeddingBatchItem(item_id=chunk.chunk_id, text=chunk.search_text) for chunk in chunks
        )
    )


class ProviderBatchEmbedding:
    def __init__(
        self,
        *,
        client: EmbeddingBatchClient,
        checkpoints: EmbeddingBatchCheckpoints,
        poll_interval_seconds: float,
    ) -> None:
        self._client = client
        self._checkpoints = checkpoints
        self._poll_interval_seconds = poll_interval_seconds

    async def submit_and_wait(
        self,
        collection: str,
        chunks: Sequence[Chunk],
        progress: ProgressListener,
        *,
        stop_requested: asyncio.Event | None,
    ) -> None:
        digest = await run_blocking(BlockingPool.FILES_AND_CPU, chunk_digest, chunks)
        handles = list(await self._resumed_handles(collection, digest))
        covered_chunk_ids = {item_id for handle in handles for item_id in handle.item_ids}
        uncovered_chunks = [chunk for chunk in chunks if chunk.chunk_id not in covered_chunk_ids]
        for part in batched(uncovered_chunks, self._client.max_items_per_batch):
            try:
                # Paid on submit: a cancel waits until the checkpoint holds the batch.
                handles = await finish_before_cancel(
                    self._submitted_and_saved(collection, digest, handles, part)
                )
            except EmbeddingBatchRejectedError as error:
                logger.warning(
                    "embedding_batch_rejected",
                    collection=collection,
                    chunks=len(part),
                    reason=str(error),
                )
        await self._wait(collection, handles, progress, stop_requested)

    async def _submitted_and_saved(
        self,
        collection: str,
        digest: str,
        handles: Sequence[EmbeddingBatchHandle],
        part: Sequence[Chunk],
    ) -> list[EmbeddingBatchHandle]:
        submitted = [*handles, await self._client.submit(_submission(part))]
        await self._checkpoints.save(
            EmbeddingBatchCheckpoint(
                collection=collection, chunk_digest=digest, handles=tuple(submitted)
            )
        )
        return submitted

    async def finished_batches(
        self,
        collection: str,
        chunks: Sequence[Chunk],
        progress: ProgressListener,
        *,
        stop_requested: asyncio.Event | None,
    ) -> FinishedBatches:
        digest = await run_blocking(BlockingPool.FILES_AND_CPU, chunk_digest, chunks)
        handles = await self._resumed_handles(collection, digest)
        statuses = await self._wait(collection, handles, progress, stop_requested)
        return FinishedBatches(
            handles=handles,
            fallback_reasons=tuple(
                _ended_reason(statuses[handle.batch_id])
                for handle in handles
                if statuses[handle.batch_id].state != "completed"
            ),
        )

    async def pages(self, handle: EmbeddingBatchHandle) -> AsyncGenerator[EmbeddingBatchPage]:
        try:
            async with aclosing(self._client.outcome_pages(handle)) as outcome_pages:
                async for page in outcome_pages:
                    yield page
        except (EmbeddingBatchFailedError, EmbeddingBatchUnavailableError) as error:
            logger.warning(
                "embedding_batch_results_unreadable", batch_id=handle.batch_id, reason=str(error)
            )

    async def usage(self, handle: EmbeddingBatchHandle, prompt_tokens: int) -> ModelUsage:
        try:
            return await self._client.usage(handle, prompt_tokens)
        except (EmbeddingBatchFailedError, EmbeddingBatchUnavailableError) as error:
            logger.warning(
                "embedding_batch_usage_unreadable", batch_id=handle.batch_id, reason=str(error)
            )
            return ModelUsage(prompt_tokens=prompt_tokens, calls=1)

    async def forget(self, collection: str) -> None:
        await self._checkpoints.clear(collection)

    async def _resumed_handles(
        self, collection: str, digest: str
    ) -> tuple[EmbeddingBatchHandle, ...]:
        checkpoint = await self._checkpoints.load(collection)
        if checkpoint is None:
            return ()
        if checkpoint.chunk_digest != digest:
            logger.info("embedding_batch_checkpoint_replaced", collection=collection)
            return ()
        return checkpoint.handles

    async def _wait(
        self,
        collection: str,
        handles: Sequence[EmbeddingBatchHandle],
        progress: ProgressListener,
        stop_requested: asyncio.Event | None,
    ) -> dict[str, EmbeddingBatchStatus]:
        stop = stop_requested if stop_requested is not None else asyncio.Event()
        statuses = {handle.batch_id: _open_status(handle) for handle in handles}
        poll_failures = dict.fromkeys(statuses, 0)
        open_handles = list(handles)
        while open_handles:
            for handle in open_handles:
                statuses[handle.batch_id] = await self._status(handle, statuses, poll_failures)
            progress(
                ProgressUpdate(
                    step=INGESTION_STEP_EMBEDDING_BATCH,
                    done=sum(status.done for status in statuses.values()),
                    total=sum(len(handle.item_ids) for handle in handles),
                )
            )
            open_handles = [handle for handle in open_handles if statuses[handle.batch_id].is_open]
            if open_handles and await is_set_within(stop, self._poll_interval_seconds):
                raise IngestionInterruptedError(collection=collection)
        return statuses

    async def _status(
        self,
        handle: EmbeddingBatchHandle,
        statuses: dict[str, EmbeddingBatchStatus],
        poll_failures: dict[str, int],
    ) -> EmbeddingBatchStatus:
        try:
            status = await self._client.poll(handle)
        except EmbeddingBatchFailedError as error:
            return EmbeddingBatchStatus(state="failed", reason=str(error))
        except EmbeddingBatchUnavailableError as error:
            poll_failures[handle.batch_id] += 1
            logger.warning(
                "embedding_batch_poll_failed",
                batch_id=handle.batch_id,
                attempt=poll_failures[handle.batch_id],
                reason=str(error),
            )
            gives_up = poll_failures[handle.batch_id] >= MAXIMUM_CONSECUTIVE_POLL_FAILURES
            if gives_up:
                return EmbeddingBatchStatus(state="failed", reason=str(error))
            return statuses[handle.batch_id]
        poll_failures[handle.batch_id] = 0
        return status

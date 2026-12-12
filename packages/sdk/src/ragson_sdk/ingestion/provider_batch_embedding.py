import hashlib
import threading
from collections.abc import Iterator, Sequence

from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.core.batching import batched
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

    def submit_and_wait(
        self,
        collection: str,
        chunks: Sequence[Chunk],
        progress: ProgressListener,
        *,
        stop_requested: threading.Event | None,
    ) -> None:
        digest = chunk_digest(chunks)
        handles = list(self._resumed_handles(collection, digest))
        covered_chunk_ids = {item_id for handle in handles for item_id in handle.item_ids}
        uncovered_chunks = [chunk for chunk in chunks if chunk.chunk_id not in covered_chunk_ids]
        for part in batched(uncovered_chunks, self._client.max_items_per_batch):
            try:
                handles.append(self._client.submit(_submission(part)))
            except EmbeddingBatchRejectedError as error:
                logger.warning(
                    "embedding_batch_rejected",
                    collection=collection,
                    chunks=len(part),
                    reason=str(error),
                )
                continue
            self._checkpoints.save(
                EmbeddingBatchCheckpoint(
                    collection=collection, chunk_digest=digest, handles=tuple(handles)
                )
            )
        self._wait(collection, handles, progress, stop_requested)

    def finished_batches(
        self,
        collection: str,
        chunks: Sequence[Chunk],
        progress: ProgressListener,
        *,
        stop_requested: threading.Event | None,
    ) -> FinishedBatches:
        handles = self._resumed_handles(collection, chunk_digest(chunks))
        statuses = self._wait(collection, handles, progress, stop_requested)
        return FinishedBatches(
            handles=handles,
            fallback_reasons=tuple(
                _ended_reason(statuses[handle.batch_id])
                for handle in handles
                if statuses[handle.batch_id].state != "completed"
            ),
        )

    def pages(self, handle: EmbeddingBatchHandle) -> Iterator[EmbeddingBatchPage]:
        try:
            yield from self._client.outcome_pages(handle)
        except (EmbeddingBatchFailedError, EmbeddingBatchUnavailableError) as error:
            logger.warning(
                "embedding_batch_results_unreadable", batch_id=handle.batch_id, reason=str(error)
            )

    def usage(self, handle: EmbeddingBatchHandle, prompt_tokens: int) -> ModelUsage:
        try:
            return self._client.usage(handle, prompt_tokens)
        except (EmbeddingBatchFailedError, EmbeddingBatchUnavailableError) as error:
            logger.warning(
                "embedding_batch_usage_unreadable", batch_id=handle.batch_id, reason=str(error)
            )
            return ModelUsage(prompt_tokens=prompt_tokens)

    def forget(self, collection: str) -> None:
        self._checkpoints.clear(collection)

    def _resumed_handles(self, collection: str, digest: str) -> tuple[EmbeddingBatchHandle, ...]:
        checkpoint = self._checkpoints.load(collection)
        if checkpoint is None:
            return ()
        if checkpoint.chunk_digest != digest:
            logger.info("embedding_batch_checkpoint_replaced", collection=collection)
            return ()
        return checkpoint.handles

    def _wait(
        self,
        collection: str,
        handles: Sequence[EmbeddingBatchHandle],
        progress: ProgressListener,
        stop_requested: threading.Event | None,
    ) -> dict[str, EmbeddingBatchStatus]:
        wakeup = stop_requested if stop_requested is not None else threading.Event()
        statuses = {handle.batch_id: _open_status(handle) for handle in handles}
        poll_failures = dict.fromkeys(statuses, 0)
        open_handles = list(handles)
        while open_handles:
            for handle in open_handles:
                statuses[handle.batch_id] = self._status(handle, statuses, poll_failures)
            progress(
                ProgressUpdate(
                    step=INGESTION_STEP_EMBEDDING_BATCH,
                    done=sum(status.done for status in statuses.values()),
                    total=sum(len(handle.item_ids) for handle in handles),
                )
            )
            open_handles = [handle for handle in open_handles if statuses[handle.batch_id].is_open]
            if open_handles and wakeup.wait(self._poll_interval_seconds):
                raise IngestionInterruptedError(collection=collection)
        return statuses

    def _status(
        self,
        handle: EmbeddingBatchHandle,
        statuses: dict[str, EmbeddingBatchStatus],
        poll_failures: dict[str, int],
    ) -> EmbeddingBatchStatus:
        try:
            status = self._client.poll(handle)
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

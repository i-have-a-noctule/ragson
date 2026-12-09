import hashlib
import threading
from collections.abc import Sequence

from rag_sdk.chunks.schemas import Chunk
from rag_sdk.core.batching import batched
from rag_sdk.core.logging import get_logger
from rag_sdk.core.progress import ProgressListener, ProgressUpdate
from rag_sdk.core.schemas import summed_usage
from rag_sdk.embedding_batches.base import EmbeddingBatchClient
from rag_sdk.embedding_batches.errors import EmbeddingBatchFailedError, EmbeddingBatchRejectedError
from rag_sdk.embedding_batches.schemas import (
    EmbeddingBatchHandle,
    EmbeddingBatchItem,
    EmbeddingBatchOutcome,
    EmbeddingBatchStatus,
    EmbeddingBatchSubmission,
)
from rag_sdk.ingestion.checkpoints import EmbeddingBatchCheckpoints
from rag_sdk.ingestion.errors import IngestionInterruptedError
from rag_sdk.ingestion.schemas import (
    INGESTION_STEP_EMBEDDING_BATCH,
    EmbeddingBatchCheckpoint,
    ProviderBatchVectors,
    SubmittedBatches,
)

logger = get_logger(__name__)

CHUNK_DIGEST_SEPARATOR = b"\x00"


def chunk_digest(chunks: Sequence[Chunk]) -> str:
    digest = hashlib.sha256()
    for chunk in chunks:
        digest.update(chunk.chunk_id.encode())
        digest.update(CHUNK_DIGEST_SEPARATOR)
        digest.update(chunk.text.encode())
        digest.update(CHUNK_DIGEST_SEPARATOR)
    return digest.hexdigest()


def _failed_status(error: EmbeddingBatchFailedError) -> EmbeddingBatchStatus:
    return EmbeddingBatchStatus(state="failed", reason=str(error))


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

    def embed(
        self,
        collection: str,
        chunks: Sequence[Chunk],
        progress: ProgressListener,
        *,
        stop_requested: threading.Event | None,
    ) -> ProviderBatchVectors:
        submitted = self._submitted_handles(collection, chunks)
        statuses = self._wait(collection, submitted.handles, progress, stop_requested)
        outcomes: list[EmbeddingBatchOutcome] = []
        fallback_reasons = list(submitted.fallback_reasons)
        for handle in submitted.handles:
            status = statuses[handle.batch_id]
            if status.state != "completed":
                fallback_reasons.append(status.reason or f"the batch ended {status.state}")
                continue
            try:
                outcome = self._client.outcome(handle)
            except EmbeddingBatchFailedError as error:
                fallback_reasons.append(str(error))
                continue
            if outcome.failed_item_ids:
                fallback_reasons.append(f"{len(outcome.failed_item_ids)} items failed")
            outcomes.append(outcome)
        return ProviderBatchVectors(
            vectors={
                item_id: vector
                for outcome in outcomes
                for item_id, vector in outcome.vectors.items()
            },
            fallback_reasons=tuple(fallback_reasons),
            usage=summed_usage(outcome.usage for outcome in outcomes),
        )

    def forget(self, collection: str) -> None:
        self._checkpoints.clear(collection)

    def _submitted_handles(self, collection: str, chunks: Sequence[Chunk]) -> SubmittedBatches:
        digest = chunk_digest(chunks)
        handles = list(self._resumed_handles(collection, digest))
        covered_chunk_ids = {item_id for handle in handles for item_id in handle.item_ids}
        uncovered_chunks = [chunk for chunk in chunks if chunk.chunk_id not in covered_chunk_ids]
        fallback_reasons: list[str] = []
        for part in batched(uncovered_chunks, self._client.max_items_per_batch):
            submission = EmbeddingBatchSubmission(
                items=tuple(
                    EmbeddingBatchItem(item_id=chunk.chunk_id, text=chunk.text) for chunk in part
                )
            )
            try:
                handles.append(self._client.submit(submission))
            except EmbeddingBatchRejectedError as error:
                fallback_reasons.append(str(error))
                continue
            self._checkpoints.save(
                EmbeddingBatchCheckpoint(
                    collection=collection, chunk_digest=digest, handles=tuple(handles)
                )
            )
        return SubmittedBatches(handles=tuple(handles), fallback_reasons=tuple(fallback_reasons))

    def _resumed_handles(self, collection: str, digest: str) -> tuple[EmbeddingBatchHandle, ...]:
        checkpoint = self._checkpoints.load(collection)
        if checkpoint is None:
            return ()
        if checkpoint.chunk_digest != digest:
            logger.info("embedding_batch_checkpoint_replaced", collection=collection)
            return ()
        logger.info(
            "embedding_batch_resumed",
            collection=collection,
            batch_ids=[handle.batch_id for handle in checkpoint.handles],
        )
        return checkpoint.handles

    def _wait(
        self,
        collection: str,
        handles: Sequence[EmbeddingBatchHandle],
        progress: ProgressListener,
        stop_requested: threading.Event | None,
    ) -> dict[str, EmbeddingBatchStatus]:
        wakeup = stop_requested if stop_requested is not None else threading.Event()
        statuses: dict[str, EmbeddingBatchStatus] = {}
        open_handles = list(handles)
        while open_handles:
            for handle in open_handles:
                statuses[handle.batch_id] = self._status(handle)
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

    def _status(self, handle: EmbeddingBatchHandle) -> EmbeddingBatchStatus:
        try:
            return self._client.poll(handle)
        except EmbeddingBatchFailedError as error:
            return _failed_status(error)

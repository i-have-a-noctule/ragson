import asyncio
from collections import deque
from collections.abc import AsyncGenerator, Awaitable, Callable, Iterator, Sequence

from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.embeddings.schemas import EmbeddingResult

ChunkBatch = Sequence[Chunk]
EmbeddedBatch = tuple[ChunkBatch, EmbeddingResult]


async def embedded_ahead(
    batches: Iterator[ChunkBatch],
    embed: Callable[[ChunkBatch], Awaitable[EmbeddingResult]],
    *,
    window: int,
    stop_requested: asyncio.Event | None,
) -> AsyncGenerator[EmbeddedBatch]:
    """Embeds up to `window` batches at once and yields them in order.

    A failed batch or a stop request starts no new batch. The batches already sent are paid, so
    they are still yielded before the error rises.
    """
    sent: deque[tuple[ChunkBatch, asyncio.Task[EmbeddingResult]]] = deque()
    failure: BaseException | None = None
    try:
        while True:
            while len(sent) < window and failure is None and not _is_set(stop_requested):
                batch = next(batches, None)
                if batch is None:
                    break
                sent.append((batch, asyncio.ensure_future(embed(batch))))
            if not sent:
                break
            batch, embedding = sent[0]
            await asyncio.wait([embedding])
            sent.popleft()
            error = embedding.exception()
            if error is None:
                yield batch, embedding.result()
            else:
                failure = failure or error
        if failure is not None:
            raise failure
    finally:
        # Only a failed write or a cancel leaves batches here.
        for _, embedding in sent:
            embedding.cancel()
        await asyncio.gather(*(embedding for _, embedding in sent), return_exceptions=True)


def _is_set(event: asyncio.Event | None) -> bool:
    return event is not None and event.is_set()

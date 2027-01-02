"""The embedding requests that an index build sends ahead of its writes.

Catches:
- a vector that is written beside the chunks of another request
- paid vectors that are lost because a later request failed
- a failed or stopped build that keeps paying for new requests
"""

import asyncio
from collections import defaultdict
from collections.abc import Mapping, Sequence
from types import MappingProxyType

import pytest

from ragson_sdk.chunks.building import concept_attributes_of
from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.embeddings.errors import EmbeddingRequestError
from ragson_sdk.embeddings.schemas import EmbeddingResult
from ragson_sdk.ingestion.embedding_window import embedded_ahead
from ragson_sdk.knowledge.okf_loader import parse_concept

CONCEPT = concept_attributes_of(parse_concept(b"Refunds.", "refunds.md"))


def batch(number: int) -> tuple[Chunk, ...]:
    return (
        Chunk(
            chunk_id=str(number),
            knowledge_base_id="shop",
            concept_path="refunds.md",
            ordinal=number,
            text=f"refund {number}",
            content_hash=str(number),
            concept=CONCEPT,
        ),
    )


class Provider:
    """Answers a request at once, or after the answer of the later request that it waits for."""

    def __init__(
        self,
        *,
        waits_for: Mapping[int, int] = MappingProxyType({}),
        failing: frozenset[int] = frozenset(),
    ) -> None:
        self.received: list[int] = []
        self._waits_for = waits_for
        self._failing = failing
        self._answered: defaultdict[int, asyncio.Event] = defaultdict(asyncio.Event)

    async def embed(self, chunks: Sequence[Chunk]) -> EmbeddingResult:
        number = chunks[0].ordinal
        self.received.append(number)
        if number in self._waits_for:
            await self._answered[self._waits_for[number]].wait()
        self._answered[number].set()
        if number in self._failing:
            raise EmbeddingRequestError(f"request {number} failed")
        return EmbeddingResult(vectors=((float(number),),), dimensions=1)


async def test_each_batch_keeps_its_vectors_when_the_answers_arrive_in_another_order():
    provider = Provider(waits_for={0: 2, 1: 2, 3: 5, 4: 5})

    embedded = [
        (chunks[0].ordinal, result.vectors)
        async for chunks, result in embedded_ahead(
            map(batch, range(6)), provider.embed, window=3, stop_requested=None
        )
    ]

    assert embedded == [(number, ((float(number),),)) for number in range(6)]


async def test_a_failed_request_still_gives_the_vectors_already_sent_and_sends_no_more():
    provider = Provider(failing=frozenset({1}))
    paid: list[int] = []

    with pytest.raises(EmbeddingRequestError, match="request 1 failed"):
        await collect_into(paid, provider, window=3)

    assert paid == [0, 2, 3]
    assert provider.received == [0, 1, 2, 3]


async def test_a_stop_request_sends_no_more_and_keeps_what_was_sent():
    provider = Provider()
    stop_requested = asyncio.Event()
    paid: list[int] = []
    asyncio.get_running_loop().call_soon(stop_requested.set)

    await collect_into(paid, provider, window=2, stop_requested=stop_requested)

    assert paid == provider.received == [0, 1]


async def collect_into(
    paid: list[int],
    provider: Provider,
    *,
    window: int,
    stop_requested: asyncio.Event | None = None,
) -> None:
    async for chunks, _ in embedded_ahead(
        map(batch, range(8)), provider.embed, window=window, stop_requested=stop_requested
    ):
        paid.append(chunks[0].ordinal)

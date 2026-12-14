import asyncio
from typing import override
from unittest.mock import AsyncMock

import pytest

from ragson_sdk.chunking.schemas import (
    AnyChunkerName,
    ChunkerName,
    ChunkingResult,
    TableChunkerName,
)
from ragson_sdk.chunks.building import with_context
from ragson_sdk.chunks.schemas import Chunk, ConceptAttributes
from ragson_sdk.core.progress import ProgressUpdate, ignore_progress
from ragson_sdk.ingestion.chunk_contexts import (
    MAXIMUM_CONTEXT_CHARACTERS,
    MAXIMUM_SEGMENT_CHARACTERS,
    ChunkContextWriter,
    InMemoryChunkContextCache,
    context_call_count,
)
from ragson_sdk.ingestion.errors import IngestionInterruptedError
from ragson_sdk.language_models.errors import LanguageModelRequestError
from ragson_sdk.language_models.schemas import CompletionRequest, CompletionResult
from ragson_sdk.testing.language_models import FAKE_USAGE, FakeLanguageModel

WRITTEN_CONTEXT = "The refund policy."


class ContextModel(FakeLanguageModel):
    def __init__(self, model_name: str = "writer", *, fails_after: int | None = None) -> None:
        super().__init__(model_name)
        self._fails_after = fails_after

    @override
    async def _complete(self, request: CompletionRequest) -> CompletionResult:
        if self._fails_after is not None and len(self.requests) >= self._fails_after:
            raise LanguageModelRequestError("rate limited")
        self.requests.append(request)
        return CompletionResult(content=f" {WRITTEN_CONTEXT} ", usage=FAKE_USAGE)


def document(
    *texts: str, path: str = "refunds.md", chunker: AnyChunkerName = ChunkerName.RECURSIVE
) -> ChunkingResult:
    return ChunkingResult(
        chunker=chunker,
        chunks=tuple(
            Chunk(
                chunk_id=f"{path}::{ordinal}",
                knowledge_base_id="demo",
                concept_path=path,
                ordinal=ordinal,
                text=text,
                content_hash=text,
                concept=ConceptAttributes(title="Refunds"),
            )
            for ordinal, text in enumerate(texts)
        ),
    )


async def write(
    writer: ChunkContextWriter,
    *results: ChunkingResult,
    stored_models: tuple[str, ...] = (),
    stop_requested: asyncio.Event | None = None,
) -> tuple[ChunkingResult, ...]:
    return (
        await writer.with_contexts(
            results,
            stored_models=stored_models,
            collection="demo",
            progress=ignore_progress,
            stop_requested=stop_requested,
        )
    ).results


async def test_every_chunk_gets_a_context_that_changes_its_hash_and_not_its_text():
    model = ContextModel()
    writer = ChunkContextWriter(
        language_model=AsyncMock(return_value=model), cache=InMemoryChunkContextCache()
    )

    (contextual,) = await write(writer, document("One.", "Two.", "Three."))

    assert [chunk.text for chunk in contextual.chunks] == ["One.", "Two.", "Three."]
    assert {chunk.context for chunk in contextual.chunks} == {WRITTEN_CONTEXT}
    assert contextual.chunks[0] == with_context(document("One.").chunks[0], WRITTEN_CONTEXT)
    assert contextual.usage.prompt_tokens == 3 * FAKE_USAGE.prompt_tokens


async def test_the_chunks_of_a_document_share_the_start_of_their_prompt():
    model = ContextModel()
    await write(
        ChunkContextWriter(
            language_model=AsyncMock(return_value=model), cache=InMemoryChunkContextCache()
        ),
        document("One.", "Two."),
    )

    first, second = (request.messages[1].content or "" for request in model.requests)
    shared = first.split("<chunk>")[0]
    assert "One.\n\nTwo." in shared
    assert second.startswith(shared)


async def test_a_second_build_makes_no_call_and_an_edit_pays_only_for_its_document():
    model = ContextModel()
    writer = ChunkContextWriter(
        language_model=AsyncMock(return_value=model), cache=InMemoryChunkContextCache()
    )
    refunds, travel = document("One.", "Two."), document("Three.", "Four.", path="travel.md")
    await write(writer, refunds, travel)
    calls_of_the_first_build = len(model.requests)

    await write(writer, refunds, travel)
    await write(writer, document("One.", "Two, edited."), travel)

    assert calls_of_the_first_build == 4
    assert len(model.requests) == 4 + 2


async def test_a_new_default_model_keeps_the_contexts_the_stored_model_wrote():
    cache = InMemoryChunkContextCache()
    old_model, new_model = ContextModel("old"), ContextModel("new")
    await write(
        ChunkContextWriter(language_model=AsyncMock(return_value=old_model), cache=cache),
        document("1.", "2."),
    )

    writer = ChunkContextWriter(language_model=AsyncMock(return_value=new_model), cache=cache)
    await write(writer, document("1.", "2."), stored_models=("old",))
    assert new_model.requests == []

    await write(writer, document("1.", "2."))
    assert len(new_model.requests) == 2


async def test_a_failed_build_keeps_the_contexts_it_paid_for():
    cache = InMemoryChunkContextCache()
    failing = ContextModel(fails_after=2)
    with pytest.raises(LanguageModelRequestError):
        await write(
            ChunkContextWriter(language_model=AsyncMock(return_value=failing), cache=cache),
            document("One.", "Two.", "Three.", "Four."),
        )
    retry = ContextModel()
    await write(
        ChunkContextWriter(language_model=AsyncMock(return_value=retry), cache=cache),
        document("One.", "Two.", "Three.", "Four."),
    )

    assert len(retry.requests) == 2


async def test_a_table_and_a_single_chunk_document_need_no_context_and_no_model():
    results = (
        document("Only."),
        document("a | b", "c | d", chunker=TableChunkerName.TABLE_ROWS),
    )

    async def no_model() -> FakeLanguageModel:
        raise AssertionError("no model is needed")

    writer = ChunkContextWriter(language_model=no_model, cache=InMemoryChunkContextCache())
    assert context_call_count(results) == 0
    assert await write(writer, *results) == results


async def test_a_long_document_is_sent_in_segments_and_a_long_context_is_cut():
    class LongContextModel(ContextModel):
        @override
        async def _complete(self, request: CompletionRequest) -> CompletionResult:
            self.requests.append(request)
            return CompletionResult(content="x" * (MAXIMUM_CONTEXT_CHARACTERS * 2))

    model = LongContextModel()
    half = "a" * (MAXIMUM_SEGMENT_CHARACTERS // 2)
    updates: list[ProgressUpdate] = []
    contextual_chunking = await ChunkContextWriter(
        language_model=AsyncMock(return_value=model), cache=InMemoryChunkContextCache()
    ).with_contexts(
        [document(half, half, "the end")],
        stored_models=(),
        collection="demo",
        progress=updates.append,
        stop_requested=None,
    )

    (contextual,) = contextual_chunking.results
    assert "the end" not in (model.requests[0].messages[1].content or "")
    assert len(contextual.chunks[0].context or "") == MAXIMUM_CONTEXT_CHARACTERS
    assert (updates[-1].done, updates[-1].total) == (3, 3)


async def test_a_requested_stop_ends_the_build_before_the_next_call():
    stop_requested = asyncio.Event()
    stop_requested.set()
    model = ContextModel()

    with pytest.raises(IngestionInterruptedError):
        await write(
            ChunkContextWriter(
                language_model=AsyncMock(return_value=model), cache=InMemoryChunkContextCache()
            ),
            document("One.", "Two."),
            stop_requested=stop_requested,
        )
    assert model.requests == []


async def test_a_repeated_chunk_is_paid_once_and_gets_one_context():
    class NumberedContextModel(ContextModel):
        @override
        async def _complete(self, request: CompletionRequest) -> CompletionResult:
            self.requests.append(request)
            return CompletionResult(content=f"Context {len(self.requests)}.")

    model = NumberedContextModel()
    cache = InMemoryChunkContextCache()
    repeated = document("Contact support.", "Refunds.", "Contact support.")
    writer = ChunkContextWriter(language_model=AsyncMock(return_value=model), cache=cache)

    (first_build,) = await write(writer, repeated)
    (second_build,) = await write(writer, repeated)

    assert len(model.requests) == 2
    assert first_build.chunks[0].context == first_build.chunks[2].context
    assert [chunk.context for chunk in second_build.chunks] == [
        chunk.context for chunk in first_build.chunks
    ]


async def test_every_model_of_the_index_is_kept_so_a_return_to_the_first_one_stays_free():
    cache = InMemoryChunkContextCache()
    first, second = ContextModel("first"), ContextModel("second")
    edited = document("One.", "Two, edited.")
    await write(
        ChunkContextWriter(language_model=AsyncMock(return_value=second), cache=cache), edited
    )

    contextual = await ChunkContextWriter(
        language_model=AsyncMock(return_value=first), cache=cache
    ).with_contexts(
        [edited],
        stored_models=("first", "second"),
        collection="demo",
        progress=ignore_progress,
        stop_requested=None,
    )

    assert first.requests == []
    assert contextual.context_models == ("first", "second")

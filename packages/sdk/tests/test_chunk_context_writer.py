import threading
from typing import override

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
    def _complete(self, request: CompletionRequest) -> CompletionResult:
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


def write(
    writer: ChunkContextWriter,
    *results: ChunkingResult,
    stored_model: str | None = None,
    stop_requested: threading.Event | None = None,
) -> tuple[ChunkingResult, ...]:
    return writer.with_contexts(
        results,
        stored_model=stored_model,
        collection="demo",
        progress=ignore_progress,
        stop_requested=stop_requested,
    )


def test_every_chunk_gets_a_context_that_changes_its_hash_and_not_its_text():
    model = ContextModel()
    writer = ChunkContextWriter(language_model=lambda: model, cache=InMemoryChunkContextCache())

    (contextual,) = write(writer, document("One.", "Two.", "Three."))

    assert [chunk.text for chunk in contextual.chunks] == ["One.", "Two.", "Three."]
    assert {chunk.context for chunk in contextual.chunks} == {WRITTEN_CONTEXT}
    assert contextual.chunks[0] == with_context(document("One.").chunks[0], WRITTEN_CONTEXT)
    assert contextual.usage.prompt_tokens == 3 * FAKE_USAGE.prompt_tokens


def test_the_chunks_of_a_document_share_the_start_of_their_prompt():
    model = ContextModel()
    write(
        ChunkContextWriter(language_model=lambda: model, cache=InMemoryChunkContextCache()),
        document("One.", "Two."),
    )

    first, second = (request.messages[1].content or "" for request in model.requests)
    shared = first.split("<chunk>")[0]
    assert "One.\n\nTwo." in shared
    assert second.startswith(shared)


def test_a_second_build_makes_no_call_and_an_edit_pays_only_for_its_document():
    model = ContextModel()
    writer = ChunkContextWriter(language_model=lambda: model, cache=InMemoryChunkContextCache())
    refunds, travel = document("One.", "Two."), document("Three.", "Four.", path="travel.md")
    write(writer, refunds, travel)
    calls_of_the_first_build = len(model.requests)

    write(writer, refunds, travel)
    write(writer, document("One.", "Two, edited."), travel)

    assert calls_of_the_first_build == 4
    assert len(model.requests) == 4 + 2


def test_a_new_default_model_keeps_the_contexts_the_stored_model_wrote():
    cache = InMemoryChunkContextCache()
    old_model, new_model = ContextModel("old"), ContextModel("new")
    write(ChunkContextWriter(language_model=lambda: old_model, cache=cache), document("1.", "2."))

    writer = ChunkContextWriter(language_model=lambda: new_model, cache=cache)
    write(writer, document("1.", "2."), stored_model="old")
    assert new_model.requests == []

    write(writer, document("1.", "2."))
    assert len(new_model.requests) == 2


def test_a_failed_build_keeps_the_contexts_it_paid_for():
    cache = InMemoryChunkContextCache()
    failing = ContextModel(fails_after=2)
    with pytest.raises(LanguageModelRequestError):
        write(
            ChunkContextWriter(language_model=lambda: failing, cache=cache),
            document("One.", "Two.", "Three.", "Four."),
        )
    retry = ContextModel()
    write(
        ChunkContextWriter(language_model=lambda: retry, cache=cache),
        document("One.", "Two.", "Three.", "Four."),
    )

    assert len(retry.requests) == 2


def test_a_table_and_a_single_chunk_document_need_no_context_and_no_model():
    results = (
        document("Only."),
        document("a | b", "c | d", chunker=TableChunkerName.TABLE_ROWS),
    )

    def no_model() -> FakeLanguageModel:
        raise AssertionError("no model is needed")

    writer = ChunkContextWriter(language_model=no_model, cache=InMemoryChunkContextCache())
    assert context_call_count(results) == 0
    assert write(writer, *results) == results


def test_a_long_document_is_sent_in_segments_and_a_long_context_is_cut():
    class LongContextModel(ContextModel):
        @override
        def _complete(self, request: CompletionRequest) -> CompletionResult:
            self.requests.append(request)
            return CompletionResult(content="x" * (MAXIMUM_CONTEXT_CHARACTERS * 2))

    model = LongContextModel()
    half = "a" * (MAXIMUM_SEGMENT_CHARACTERS // 2)
    updates: list[ProgressUpdate] = []
    (contextual,) = ChunkContextWriter(
        language_model=lambda: model, cache=InMemoryChunkContextCache()
    ).with_contexts(
        [document(half, half, "the end")],
        stored_model=None,
        collection="demo",
        progress=updates.append,
        stop_requested=None,
    )

    assert "the end" not in (model.requests[0].messages[1].content or "")
    assert len(contextual.chunks[0].context or "") == MAXIMUM_CONTEXT_CHARACTERS
    assert (updates[-1].done, updates[-1].total) == (3, 3)


def test_a_requested_stop_ends_the_build_before_the_next_call():
    stop_requested = threading.Event()
    stop_requested.set()
    model = ContextModel()

    with pytest.raises(IngestionInterruptedError):
        write(
            ChunkContextWriter(language_model=lambda: model, cache=InMemoryChunkContextCache()),
            document("One.", "Two."),
            stop_requested=stop_requested,
        )
    assert model.requests == []

import threading
from abc import ABC, abstractmethod
from collections.abc import Callable, Iterator, Sequence
from dataclasses import dataclass, field
from functools import partial
from hashlib import sha256
from typing import override

from ragson_sdk.chunking.schemas import ChunkingResult, TableChunkerName
from ragson_sdk.chunks.building import with_context
from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.core.batching import batched
from ragson_sdk.core.fan_out import MAXIMUM_FAN_OUT_WORKERS, fan_out
from ragson_sdk.core.progress import ProgressListener, ProgressUpdate
from ragson_sdk.core.schemas import ModelUsage, summed_usage
from ragson_sdk.ingestion.errors import IngestionInterruptedError
from ragson_sdk.ingestion.prompts import ChunkContextPrompt, ChunkContextRequest
from ragson_sdk.ingestion.schemas import INGESTION_STEP_CHUNK_CONTEXT
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.tracing.noop import NoopTracingRuntime
from ragson_sdk.tracing.schemas import SpanRequest

MAXIMUM_SEGMENT_CHARACTERS = 60_000
MAXIMUM_CONTEXT_CHARACTERS = 600
CHUNK_JOINER = "\n\n"
CACHE_KEY_SEPARATOR = "\x00"


class ChunkContextCache(ABC):
    """Keeps every context a model wrote, so an unchanged chunk is never paid for twice."""

    @abstractmethod
    def load(self, keys: Sequence[str]) -> dict[str, str]: ...

    @abstractmethod
    def save(self, key: str, context: str) -> None: ...


class InMemoryChunkContextCache(ChunkContextCache):
    def __init__(self) -> None:
        self.contexts_by_key: dict[str, str] = {}

    @override
    def load(self, keys: Sequence[str]) -> dict[str, str]:
        return {key: self.contexts_by_key[key] for key in keys if key in self.contexts_by_key}

    @override
    def save(self, key: str, context: str) -> None:
        self.contexts_by_key[key] = context


def needs_contexts(result: ChunkingResult) -> bool:
    """A table chunk already has its headers, and a single chunk is the whole document."""
    return not isinstance(result.chunker, TableChunkerName) and len(result.chunks) > 1


def context_call_count(results: Sequence[ChunkingResult]) -> int:
    """The most calls a build can make; every context in the cache is one call less."""
    return sum(len(result.chunks) for result in results if needs_contexts(result))


@dataclass
class _ContextRun:
    language_model: LanguageModel
    # The model that wrote the contexts the index already has; a new default does not replace them.
    stored_model: str | None
    collection: str
    progress: ProgressListener
    stop_requested: threading.Event | None
    total: int
    done: int = field(default=0)

    def report(self, finished_count: int) -> None:
        self.done += finished_count
        self.progress(
            ProgressUpdate(step=INGESTION_STEP_CHUNK_CONTEXT, done=self.done, total=self.total)
        )

    def stop_if_requested(self) -> None:
        if self.stop_requested is not None and self.stop_requested.is_set():
            raise IngestionInterruptedError(collection=self.collection)


class ChunkContextWriter:
    def __init__(
        self,
        *,
        language_model: Callable[[], LanguageModel],
        cache: ChunkContextCache,
        tracing: TracingRuntime | None = None,
    ) -> None:
        self._language_model = language_model
        self._cache = cache
        self._prompt = ChunkContextPrompt()
        self._tracing = tracing if tracing is not None else NoopTracingRuntime()

    @property
    def model_name(self) -> str:
        return self._language_model().model_name

    def with_contexts(
        self,
        results: Sequence[ChunkingResult],
        *,
        stored_model: str | None,
        collection: str,
        progress: ProgressListener,
        stop_requested: threading.Event | None,
    ) -> tuple[ChunkingResult, ...]:
        total = context_call_count(results)
        if total == 0:
            return tuple(results)
        run = _ContextRun(
            language_model=self._language_model(),
            stored_model=stored_model,
            collection=collection,
            progress=progress,
            stop_requested=stop_requested,
            total=total,
        )
        run.report(0)
        with self._tracing.span(
            SpanRequest(name="ingest.chunk_context", metadata={"chunks": total})
        ):
            return tuple(
                self._contextual(result, run) if needs_contexts(result) else result
                for result in results
            )

    def _contextual(self, result: ChunkingResult, run: _ContextRun) -> ChunkingResult:
        chunks: list[Chunk] = []
        usage = result.usage
        for segment in _segments_of(result.chunks):
            segment_chunks, segment_usage = self._contextual_segment(segment, run)
            chunks.extend(segment_chunks)
            usage = usage.plus(segment_usage)
        return result.model_copy(update={"chunks": tuple(chunks), "usage": usage})

    def _contextual_segment(
        self, segment: Sequence[Chunk], run: _ContextRun
    ) -> tuple[list[Chunk], ModelUsage]:
        document = _document_text(segment)
        requests = [
            ChunkContextRequest(document=document, chunk=_chunk_text(chunk)) for chunk in segment
        ]
        contexts = self._cached_contexts(requests, run)
        missing_positions = [
            position for position, context in enumerate(contexts) if context is None
        ]
        run.report(len(segment) - len(missing_positions))
        usages: list[ModelUsage] = []
        for positions in _call_groups(missing_positions):
            run.stop_if_requested()
            written = fan_out(
                [partial(self._written_context, requests[position], run) for position in positions]
            )
            for position, (context, usage) in zip(positions, written, strict=True):
                contexts[position] = context
                usages.append(usage)
            run.report(len(positions))
        chunks = [
            with_context(chunk, context or None)
            for chunk, context in zip(segment, contexts, strict=True)
        ]
        return chunks, summed_usage(usages)

    def _cached_contexts(
        self, requests: Sequence[ChunkContextRequest], run: _ContextRun
    ) -> list[str | None]:
        model_names = [run.language_model.model_name]
        if run.stored_model is not None and run.stored_model not in model_names:
            model_names.append(run.stored_model)
        keys_by_request = [
            [self._cache_key(model_name, request) for model_name in model_names]
            for request in requests
        ]
        cached = self._cache.load([key for keys in keys_by_request for key in keys])
        return [
            next((cached[key] for key in keys if key in cached), None) for keys in keys_by_request
        ]

    def _written_context(
        self, request: ChunkContextRequest, run: _ContextRun
    ) -> tuple[str, ModelUsage]:
        completion = run.language_model.complete(self._prompt.completion_request(request))
        context = completion.text.strip()[:MAXIMUM_CONTEXT_CHARACTERS].strip()
        # Saved as it arrives, so a build that fails later does not pay for it again.
        self._cache.save(self._cache_key(run.language_model.model_name, request), context)
        return context, completion.usage

    def _cache_key(self, model_name: str, request: ChunkContextRequest) -> str:
        key_parts = (model_name, self._prompt.version(request), request.document, request.chunk)
        return sha256(CACHE_KEY_SEPARATOR.join(key_parts).encode()).hexdigest()


def _segments_of(chunks: Sequence[Chunk]) -> Iterator[list[Chunk]]:
    """Consecutive chunks that fit one prompt, so an edit far away keeps the other segments."""
    segment: list[Chunk] = []
    segment_characters = 0
    for chunk in chunks:
        is_full = segment_characters + len(chunk.text) > MAXIMUM_SEGMENT_CHARACTERS
        if segment and is_full:
            yield segment
            segment, segment_characters = [], 0
        segment.append(chunk)
        segment_characters += len(chunk.text)
    if segment:
        yield segment


def _document_text(segment: Sequence[Chunk]) -> str:
    title = segment[0].concept.title or segment[0].concept_path
    return f"Title: {title}\n\n{CHUNK_JOINER.join(chunk.text for chunk in segment)}"


def _chunk_text(chunk: Chunk) -> str:
    return f"Section: {chunk.heading_path}\n{chunk.text}" if chunk.heading_path else chunk.text


def _call_groups(positions: Sequence[int]) -> Iterator[tuple[int, ...]]:
    """The first call goes alone, so the provider has the document cached for the others."""
    yield from batched(positions[:1], 1)
    yield from batched(positions[1:], MAXIMUM_FAN_OUT_WORKERS)

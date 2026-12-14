import asyncio
from abc import ABC, abstractmethod
from collections import defaultdict
from collections.abc import Awaitable, Callable, Iterator, Sequence
from dataclasses import dataclass
from functools import partial
from hashlib import sha256
from typing import override

from ragson_sdk.chunking.schemas import ChunkingResult, TableChunkerName
from ragson_sdk.chunks.building import with_context
from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.core.batching import batched
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.fan_out import MAXIMUM_FAN_OUT_CALLS, fan_out
from ragson_sdk.core.progress import ProgressListener, ProgressUpdate
from ragson_sdk.core.schemas import ModelUsage, summed_usage
from ragson_sdk.ingestion.errors import raise_if_stop_requested
from ragson_sdk.ingestion.prompts import ChunkContextPrompt, ChunkContextRequest
from ragson_sdk.ingestion.schemas import INGESTION_STEP_CHUNK_CONTEXT, ContextualChunking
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
    async def load(self, keys: Sequence[str]) -> dict[str, str]: ...

    @abstractmethod
    async def save(self, key: str, context: str) -> None: ...


class InMemoryChunkContextCache(ChunkContextCache):
    def __init__(self) -> None:
        self.contexts_by_key: dict[str, str] = {}

    @override
    async def load(self, keys: Sequence[str]) -> dict[str, str]:
        return {key: self.contexts_by_key[key] for key in keys if key in self.contexts_by_key}

    @override
    async def save(self, key: str, context: str) -> None:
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
    # The models of the index come first, so a new default never replaces a context it has.
    context_models: tuple[str, ...]
    collection: str
    progress: ProgressListener
    stop_requested: asyncio.Event | None
    total: int
    done: int = 0

    def report(self, finished_count: int) -> None:
        self.done += finished_count
        self.progress(
            ProgressUpdate(step=INGESTION_STEP_CHUNK_CONTEXT, done=self.done, total=self.total)
        )

    def stop_if_requested(self) -> None:
        raise_if_stop_requested(self.stop_requested, collection=self.collection)


class ChunkContextWriter:
    def __init__(
        self,
        *,
        language_model: Callable[[], Awaitable[LanguageModel]],
        cache: ChunkContextCache,
        tracing: TracingRuntime | None = None,
    ) -> None:
        self._language_model = language_model
        self._cache = cache
        self._prompt = ChunkContextPrompt()
        self._tracing = tracing if tracing is not None else NoopTracingRuntime()

    async def with_contexts(
        self,
        results: Sequence[ChunkingResult],
        *,
        stored_models: tuple[str, ...],
        collection: str,
        progress: ProgressListener,
        stop_requested: asyncio.Event | None,
    ) -> ContextualChunking:
        total = context_call_count(results)
        if total == 0:
            return ContextualChunking(results=tuple(results), context_models=stored_models)
        language_model = await self._language_model()
        run = _ContextRun(
            language_model=language_model,
            context_models=tuple(dict.fromkeys((*stored_models, language_model.model_name))),
            collection=collection,
            progress=progress,
            stop_requested=stop_requested,
            total=total,
        )
        run.report(0)
        with self._tracing.span(
            SpanRequest(name="ingest.chunk_context", metadata={"chunks": total})
        ):
            return ContextualChunking(
                results=tuple(
                    [
                        await self._contextual(result, run) if needs_contexts(result) else result
                        for result in results
                    ]
                ),
                context_models=run.context_models,
            )

    async def _contextual(self, result: ChunkingResult, run: _ContextRun) -> ChunkingResult:
        chunks: list[Chunk] = []
        usage = result.usage
        for segment in _segments_of(result.chunks):
            segment_chunks, segment_usage = await self._contextual_segment(segment, run)
            chunks.extend(segment_chunks)
            usage = usage.plus(segment_usage)
        return result.model_copy(update={"chunks": tuple(chunks), "usage": usage})

    async def _contextual_segment(
        self, segment: Sequence[Chunk], run: _ContextRun
    ) -> tuple[list[Chunk], ModelUsage]:
        document = _document_text(segment)
        requests = [
            ChunkContextRequest(document=document, chunk=_chunk_text(chunk)) for chunk in segment
        ]
        contexts = await self._cached_contexts(requests, run)
        # Repeated chunks of one document are one request, so they are paid once and read the same.
        missing_positions: defaultdict[ChunkContextRequest, list[int]] = defaultdict(list)
        for position, context in enumerate(contexts):
            if context is None:
                missing_positions[requests[position]].append(position)
        run.report(sum(context is not None for context in contexts))
        usages: list[ModelUsage] = []
        for group in _call_groups(tuple(missing_positions)):
            run.stop_if_requested()
            written = await fan_out(
                [partial(self._written_context, request, run) for request in group]
            )
            for request, (context, usage) in zip(group, written, strict=True):
                for position in missing_positions[request]:
                    contexts[position] = context
                usages.append(usage)
            run.report(sum(len(missing_positions[request]) for request in group))
        chunks = [
            with_context(chunk, context or None)
            for chunk, context in zip(segment, contexts, strict=True)
        ]
        return chunks, summed_usage(usages)

    async def _cached_contexts(
        self, requests: Sequence[ChunkContextRequest], run: _ContextRun
    ) -> list[str | None]:
        keys_by_request = await run_blocking(
            BlockingPool.FILES_AND_CPU, self._cache_keys, requests, run.context_models
        )
        cached = await self._cache.load([key for keys in keys_by_request for key in keys])
        return [
            next((cached[key] for key in keys if key in cached), None) for keys in keys_by_request
        ]

    async def _written_context(
        self, request: ChunkContextRequest, run: _ContextRun
    ) -> tuple[str, ModelUsage]:
        completion = await run.language_model.complete(self._prompt.completion_request(request))
        context = completion.text.strip()[:MAXIMUM_CONTEXT_CHARACTERS].strip()
        # Saved as it arrives, so a build that fails later does not pay for it again.
        await self._cache.save(self._cache_key(run.language_model.model_name, request), context)
        return context, completion.usage

    def _cache_keys(
        self, requests: Sequence[ChunkContextRequest], model_names: Sequence[str]
    ) -> list[list[str]]:
        return [
            [self._cache_key(model_name, request) for model_name in model_names]
            for request in requests
        ]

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


def _call_groups(
    requests: Sequence[ChunkContextRequest],
) -> Iterator[tuple[ChunkContextRequest, ...]]:
    """The first call goes alone, so the provider has the document cached for the others."""
    yield from batched(requests[:1], 1)
    yield from batched(requests[1:], MAXIMUM_FAN_OUT_CALLS)

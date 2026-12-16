import asyncio
from abc import ABC, abstractmethod
from collections.abc import Sequence
from functools import partial
from hashlib import sha256
from typing import override

from pydantic import JsonValue

from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.core.batching import batched
from ragson_sdk.core.fan_out import MAXIMUM_FAN_OUT_CALLS, fan_out
from ragson_sdk.core.logging import get_logger
from ragson_sdk.core.progress import ProgressListener, ProgressUpdate, ignore_progress
from ragson_sdk.core.schemas import ModelUsage, summed_usage
from ragson_sdk.entity_graphs.errors import raise_if_stop_requested
from ragson_sdk.entity_graphs.normalization import cleaned_extraction
from ragson_sdk.entity_graphs.prompts import EntitiesPrompt, FactsPrompt, FactsRequest
from ragson_sdk.entity_graphs.schemas import ChunkExtraction, ExtractionSource
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.language_models.errors import JsonOutputParseError
from ragson_sdk.language_models.json_output import parse_json_values
from ragson_sdk.language_models.schemas import CompletionRequest
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.tracing.noop import NoopTracingRuntime
from ragson_sdk.tracing.schemas import SpanRequest

logger = get_logger(__name__)

# One call names the entities, the other writes the facts.
MODEL_CALLS_PER_CHUNK = 2
ENTITY_GRAPH_STEP_EXTRACTING = "extracting_facts"
CHUNK_KEY_SEPARATOR = "\x00"


class EntityExtractionCache(ABC):
    """Keeps every extraction that a model or an agent made, so a chunk is never paid for twice."""

    @abstractmethod
    async def load(self, chunk_keys: Sequence[str]) -> dict[str, ChunkExtraction]: ...

    @abstractmethod
    async def save(self, extraction: ChunkExtraction, *, extractor: str) -> None: ...


class InMemoryEntityExtractionCache(EntityExtractionCache):
    def __init__(self) -> None:
        self.extractions: dict[str, ChunkExtraction] = {}

    @override
    async def load(self, chunk_keys: Sequence[str]) -> dict[str, ChunkExtraction]:
        return {key: self.extractions[key] for key in chunk_keys if key in self.extractions}

    @override
    async def save(self, extraction: ChunkExtraction, *, extractor: str) -> None:
        self.extractions[extraction.chunk_key] = extraction


def extraction_source_of(chunk: Chunk) -> ExtractionSource:
    title = chunk.concept.title or chunk.concept_path
    key_parts = (title, chunk.heading_path or "", chunk.text)
    return ExtractionSource(
        chunk_key=sha256(CHUNK_KEY_SEPARATOR.join(key_parts).encode()).hexdigest(),
        title=title,
        heading=chunk.heading_path,
        text=chunk.text,
    )


class EntityExtractor:
    def __init__(
        self,
        *,
        language_model: LanguageModel,
        cache: EntityExtractionCache,
        tracing: TracingRuntime | None = None,
    ) -> None:
        self._language_model = language_model
        self._cache = cache
        self._entities_prompt = EntitiesPrompt()
        self._facts_prompt = FactsPrompt()
        self._tracing = tracing if tracing is not None else NoopTracingRuntime()

    async def extract_missing(
        self,
        sources: Sequence[ExtractionSource],
        *,
        progress: ProgressListener = ignore_progress,
        stop_requested: asyncio.Event | None = None,
    ) -> ModelUsage:
        """Extracts each chunk that has no extraction yet.

        Unlike the chunk contexts, the only chunk of a document counts too: it holds facts.
        """
        sources_by_key = {source.chunk_key: source for source in sources}
        extracted = await self._cache.load(tuple(sources_by_key))
        missing = [source for key, source in sources_by_key.items() if key not in extracted]
        if not missing:
            return ModelUsage()
        done = len(extracted)
        usages: list[ModelUsage] = []
        span = SpanRequest(name="entity_graph.extract", metadata={"chunks": len(missing)})
        with self._tracing.span(span):
            for group in batched(missing, MAXIMUM_FAN_OUT_CALLS):
                progress(_progress(done, len(sources_by_key)))
                raise_if_stop_requested(stop_requested)
                # An agent can save some of these chunks while the model reads the others.
                saved_meanwhile = await self._cache.load([source.chunk_key for source in group])
                usages.extend(
                    await fan_out(
                        [
                            partial(self._extract, source)
                            for source in group
                            if source.chunk_key not in saved_meanwhile
                        ]
                    )
                )
                done += len(group)
            progress(_progress(done, len(sources_by_key)))
        return summed_usage(usages)

    async def _extract(self, source: ExtractionSource) -> ModelUsage:
        entities, entities_usage = await _json_answer(
            self._language_model, self._entities_prompt.completion_request(source)
        )
        named = cleaned_extraction(source.chunk_key, entities=entities or (), facts=())
        facts, facts_usage = await _json_answer(
            self._language_model,
            self._facts_prompt.completion_request(
                FactsRequest(source=source, entities=named.entities)
            ),
        )
        if facts is not None:
            # Saved as it arrives, so a build that fails later does not pay for it again.
            await self._cache.save(
                cleaned_extraction(source.chunk_key, entities=entities or (), facts=facts),
                extractor=self._language_model.model_name,
            )
        else:
            # Not saved: a chunk with no facts would count as read, and no later build would try it.
            logger.warning("entity_extraction_unreadable", chunk_key=source.chunk_key)
        return entities_usage.plus(facts_usage)


async def _json_answer(
    language_model: LanguageModel, request: CompletionRequest
) -> tuple[Sequence[JsonValue] | None, ModelUsage]:
    """No values when the model did not answer with JSON; its tokens are paid either way."""
    completion = await language_model.complete(request)
    try:
        return parse_json_values(completion.content), completion.usage
    except JsonOutputParseError:
        return None, completion.usage


def _progress(done: int, total: int) -> ProgressUpdate:
    return ProgressUpdate(step=ENTITY_GRAPH_STEP_EXTRACTING, done=done, total=total)

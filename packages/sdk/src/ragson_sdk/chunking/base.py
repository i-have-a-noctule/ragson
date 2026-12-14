from abc import abstractmethod
from collections.abc import Sequence
from typing import ClassVar, final, override

from ragson_sdk.chunking.breadcrumbs import BREADCRUMB_TEXT_SEPARATOR, breadcrumb_of
from ragson_sdk.chunking.schemas import (
    AnyChunkerName,
    ChunkingRequest,
    ChunkingResult,
    TextSection,
    TextSplit,
)
from ragson_sdk.chunks.building import chunk_content_hash, concept_attributes_of
from ragson_sdk.chunks.schemas import Chunk, ConceptAttributes, ParentPassage
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.component import Component
from ragson_sdk.knowledge.schemas import ConceptDoc
from ragson_sdk.tracing.payloads import observation_usage
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest

CHUNK_ID_SEPARATOR = "::"


class Chunker(Component):
    family: ClassVar[str] = "chunking"
    name: ClassVar[AnyChunkerName]

    @final
    async def chunk(self, request: ChunkingRequest) -> ChunkingResult:
        span = SpanRequest(
            name=self.span_name("chunk"),
            metadata={"component": self.name, "concept_path": request.concept.path},
        )
        with self._tracing.span(span) as observation:
            split = await self._split(request.concept)
            chunks = await run_blocking(
                BlockingPool.FILES_AND_CPU, _chunks_from_sections, request, split.sections
            )
            observation.update(
                ObservationUpdate(
                    metadata={"chunks": len(chunks)}, usage=observation_usage(split.usage)
                )
            )
            return ChunkingResult(chunker=self.name, chunks=chunks, usage=split.usage)

    @abstractmethod
    async def _split(self, concept: ConceptDoc) -> TextSplit: ...


class LocalChunker(Chunker):
    """A chunker that makes no call: its split is CPU work, so it runs off the event loop."""

    @final
    @override
    async def _split(self, concept: ConceptDoc) -> TextSplit:
        return await run_blocking(BlockingPool.FILES_AND_CPU, self._split_locally, concept)

    @abstractmethod
    def _split_locally(self, concept: ConceptDoc) -> TextSplit: ...


def _chunks_from_sections(
    request: ChunkingRequest, sections: Sequence[TextSection]
) -> tuple[Chunk, ...]:
    concept_attributes = concept_attributes_of(request.concept)
    non_empty_sections = [
        section.model_copy(update={"text": section.text.strip()})
        for section in sections
        if section.text.strip()
    ]
    return tuple(
        _chunk(request, concept_attributes, ordinal, section)
        for ordinal, section in enumerate(non_empty_sections)
    )


def _chunk(
    request: ChunkingRequest,
    concept_attributes: ConceptAttributes,
    ordinal: int,
    section: TextSection,
) -> Chunk:
    breadcrumb = (
        breadcrumb_of(request.concept, section.heading_path) if request.include_breadcrumb else None
    )
    text = _with_breadcrumb(section.text, breadcrumb)
    parent = _parent_of(section, breadcrumb)
    return Chunk(
        chunk_id=f"{request.concept.path}{CHUNK_ID_SEPARATOR}{ordinal}",
        knowledge_base_id=request.knowledge_base_id,
        concept_path=request.concept.path,
        ordinal=ordinal,
        heading_path=section.heading_path,
        breadcrumb=breadcrumb,
        text=text,
        content_hash=chunk_content_hash(text, parent),
        concept=concept_attributes,
        parent=parent,
    )


def _with_breadcrumb(text: str, breadcrumb: str | None) -> str:
    return f"{breadcrumb}{BREADCRUMB_TEXT_SEPARATOR}{text}" if breadcrumb else text


def _parent_of(section: TextSection, breadcrumb: str | None) -> ParentPassage | None:
    if section.parent is None:
        return None
    return section.parent.model_copy(
        update={"text": _with_breadcrumb(section.parent.text, breadcrumb)}
    )

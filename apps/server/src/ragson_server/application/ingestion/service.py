import math
from collections.abc import Sequence, Set
from dataclasses import dataclass
from operator import attrgetter

from ragson_sdk.chunking.factory import build_chunker_router
from ragson_sdk.chunking.routing import ChunkerRouter
from ragson_sdk.chunking.schemas import ChunkerName, ChunkingRequest
from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.ingestion.chunk_contexts import context_call_count
from ragson_sdk.knowledge.schemas import ConceptDoc, KnowledgeBundle
from ragson_server.application.ingestion.errors import UnknownPreviewDocumentError
from ragson_server.application.ingestion.schemas import (
    ChunkingPreview,
    ChunkingPreviewRequest,
    ChunkPreview,
    ChunkSizeBucket,
    ChunkSizeSummary,
    DocumentChunkingPreview,
    DocumentOutline,
)

CHUNK_SIZE_BUCKET_UPPER_BOUNDS = (200, 500, 1000, 2000, 4000)


@dataclass(frozen=True, slots=True)
class _ChunkedDocument:
    chunk_sizes: tuple[int, ...]
    context_calls: int
    # Empty for a document outside the page, which shows only its count.
    shown_chunks: tuple[Chunk, ...]


def _size_buckets(chunk_sizes: list[int]) -> list[ChunkSizeBucket]:
    lower_bounds = (0, *CHUNK_SIZE_BUCKET_UPPER_BOUNDS)
    upper_bounds: tuple[int | None, ...] = (*CHUNK_SIZE_BUCKET_UPPER_BOUNDS, None)
    return [
        ChunkSizeBucket(
            lower_bound_characters=lower_bound,
            upper_bound_characters=upper_bound,
            chunks=sum(
                1
                for size in chunk_sizes
                if size >= lower_bound and (upper_bound is None or size < upper_bound)
            ),
        )
        for lower_bound, upper_bound in zip(lower_bounds, upper_bounds, strict=True)
    ]


def _size_summary(documents: Sequence[_ChunkedDocument]) -> ChunkSizeSummary:
    chunk_sizes = [size for document in documents for size in document.chunk_sizes]
    sizes_or_zero = chunk_sizes or [0]
    return ChunkSizeSummary(
        documents=len(documents),
        chunks=len(chunk_sizes),
        average_characters=sum(sizes_or_zero) / len(sizes_or_zero),
        smallest_characters=min(sizes_or_zero),
        largest_characters=max(sizes_or_zero),
        size_buckets=_size_buckets(chunk_sizes) if chunk_sizes else [],
        context_calls=sum(document.context_calls for document in documents),
    )


def _document_preview(concept: ConceptDoc, chunks: Sequence[Chunk]) -> DocumentChunkingPreview:
    return DocumentChunkingPreview(
        concept_path=concept.path,
        title=concept.title,
        characters=len(concept.body),
        chunks=[
            ChunkPreview(
                ordinal=chunk.ordinal,
                heading_path=chunk.heading_path,
                text=chunk.text,
                characters=len(chunk.text),
            )
            for chunk in chunks
        ],
    )


async def _chunk_concepts(
    chunker: ChunkerRouter,
    concepts: Sequence[ConceptDoc],
    knowledge_base_id: str,
    *,
    include_breadcrumb: bool,
    shown_paths: Set[str],
) -> dict[str, _ChunkedDocument]:
    documents: dict[str, _ChunkedDocument] = {}
    for concept in concepts:
        chunking = await chunker.chunk(
            ChunkingRequest(
                knowledge_base_id=knowledge_base_id,
                concept=concept,
                include_breadcrumb=include_breadcrumb,
            )
        )
        documents[concept.path] = _ChunkedDocument(
            chunk_sizes=tuple(len(chunk.text) for chunk in chunking.chunks),
            context_calls=context_call_count((chunking,)),
            shown_chunks=chunking.chunks if concept.path in shown_paths else (),
        )
    return documents


async def preview_chunking(
    bundle: KnowledgeBundle,
    request: ChunkingPreviewRequest,
    embedding_model: EmbeddingModel,
    *,
    asset_paths_without_variant: frozenset[str] = frozenset(),
) -> ChunkingPreview:
    chunker = build_chunker_router(request.chunking, embedding_model=embedding_model)
    ordered_concepts = sorted(bundle.concepts, key=attrgetter("path"))
    if request.concept_path is None:
        documents_per_page = request.documents_per_page
        page_count = max(math.ceil(len(ordered_concepts) / documents_per_page), 1)
        page = min(request.page, page_count)
        first_document = (page - 1) * documents_per_page
        page_concepts = ordered_concepts[first_document : first_document + documents_per_page]
    else:
        paths = [concept.path for concept in ordered_concepts]
        if request.concept_path not in paths:
            raise UnknownPreviewDocumentError(request.concept_path)
        documents_per_page = 1
        page_count = len(ordered_concepts)
        page = paths.index(request.concept_path) + 1
        page_concepts = [ordered_concepts[page - 1]]

    embeds_every_sentence = request.chunking.chunker is ChunkerName.SEMANTIC
    documents_by_path = await _chunk_concepts(
        chunker,
        page_concepts if embeds_every_sentence else ordered_concepts,
        bundle.knowledge_base_id,
        include_breadcrumb=request.chunking.include_breadcrumb,
        shown_paths={concept.path for concept in page_concepts},
    )
    knowledge_base_summary = (
        None if embeds_every_sentence else _size_summary(list(documents_by_path.values()))
    )
    return ChunkingPreview(
        knowledge_base_id=bundle.knowledge_base_id,
        chunking=request.chunking,
        page=page,
        page_count=page_count,
        documents_per_page=documents_per_page,
        total_documents=len(ordered_concepts),
        documents=[
            _document_preview(concept, documents_by_path[concept.path].shown_chunks)
            for concept in page_concepts
        ],
        outline=[
            DocumentOutline(
                concept_path=concept.path,
                title=concept.title,
                characters=len(concept.body),
                chunks=(
                    len(documents_by_path[concept.path].chunk_sizes)
                    if concept.path in documents_by_path
                    else None
                ),
                reads_knowledge_base_parse=concept.asset_path in asset_paths_without_variant,
            )
            for concept in ordered_concepts
        ],
        knowledge_base_summary=knowledge_base_summary,
    )

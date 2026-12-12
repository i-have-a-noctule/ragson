import math
from collections.abc import Sequence
from operator import attrgetter

from ragson_sdk.chunking.factory import build_chunker_router
from ragson_sdk.chunking.routing import ChunkerRouter
from ragson_sdk.chunking.schemas import ChunkerName, ChunkingRequest
from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.knowledge.schemas import ConceptDoc, KnowledgeBundle
from ragson_server.application.ingestion.schemas import (
    ChunkingPreview,
    ChunkingPreviewRequest,
    ChunkPreview,
    ChunkSizeBucket,
    ChunkSizeSummary,
    DocumentChunkingPreview,
)

CHUNK_SIZE_BUCKET_UPPER_BOUNDS = (200, 500, 1000, 2000, 4000)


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


def _size_summary(documents: int, chunks: Sequence[Chunk]) -> ChunkSizeSummary:
    chunk_sizes = [len(chunk.text) for chunk in chunks] or [0]
    return ChunkSizeSummary(
        documents=documents,
        chunks=len(chunks),
        average_characters=sum(chunk_sizes) / len(chunk_sizes),
        smallest_characters=min(chunk_sizes),
        largest_characters=max(chunk_sizes),
        size_buckets=_size_buckets(chunk_sizes) if chunks else [],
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


def _chunk_concepts(
    chunker: ChunkerRouter,
    concepts: Sequence[ConceptDoc],
    knowledge_base_id: str,
    *,
    include_breadcrumb: bool,
) -> dict[str, tuple[Chunk, ...]]:
    return {
        concept.path: chunker.chunk(
            ChunkingRequest(
                knowledge_base_id=knowledge_base_id,
                concept=concept,
                include_breadcrumb=include_breadcrumb,
            )
        ).chunks
        for concept in concepts
    }


def preview_chunking(
    bundle: KnowledgeBundle, request: ChunkingPreviewRequest, embedding_model: EmbeddingModel
) -> ChunkingPreview:
    chunker = build_chunker_router(request.chunking, embedding_model=embedding_model)
    ordered_concepts = sorted(bundle.concepts, key=attrgetter("path"))
    page_count = max(math.ceil(len(ordered_concepts) / request.documents_per_page), 1)
    page = min(request.page, page_count)
    first_document = (page - 1) * request.documents_per_page
    page_concepts = ordered_concepts[first_document : first_document + request.documents_per_page]

    embeds_every_sentence = request.chunking.chunker is ChunkerName.SEMANTIC
    chunks_by_concept_path = _chunk_concepts(
        chunker,
        page_concepts if embeds_every_sentence else ordered_concepts,
        bundle.knowledge_base_id,
        include_breadcrumb=request.chunking.include_breadcrumb,
    )
    knowledge_base_summary = (
        None
        if embeds_every_sentence
        else _size_summary(
            len(ordered_concepts),
            [chunk for chunks in chunks_by_concept_path.values() for chunk in chunks],
        )
    )
    return ChunkingPreview(
        knowledge_base_id=bundle.knowledge_base_id,
        chunking=request.chunking,
        page=page,
        page_count=page_count,
        documents_per_page=request.documents_per_page,
        total_documents=len(ordered_concepts),
        documents=[
            _document_preview(concept, chunks_by_concept_path[concept.path])
            for concept in page_concepts
        ],
        knowledge_base_summary=knowledge_base_summary,
    )

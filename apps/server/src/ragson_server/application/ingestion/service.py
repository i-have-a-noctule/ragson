import math
from collections.abc import Sequence
from operator import attrgetter

from ragson_sdk.chunking.factory import build_chunker_router
from ragson_sdk.chunking.routing import ChunkerRouter
from ragson_sdk.chunking.schemas import ChunkerName, ChunkingRequest, ChunkingResult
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


def _size_summary(results: Sequence[ChunkingResult]) -> ChunkSizeSummary:
    chunks = [chunk for result in results for chunk in result.chunks]
    chunk_sizes = [len(chunk.text) for chunk in chunks] or [0]
    return ChunkSizeSummary(
        documents=len(results),
        chunks=len(chunks),
        average_characters=sum(chunk_sizes) / len(chunk_sizes),
        smallest_characters=min(chunk_sizes),
        largest_characters=max(chunk_sizes),
        size_buckets=_size_buckets(chunk_sizes) if chunks else [],
        context_calls=context_call_count(results),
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
) -> dict[str, ChunkingResult]:
    return {
        concept.path: await chunker.chunk(
            ChunkingRequest(
                knowledge_base_id=knowledge_base_id,
                concept=concept,
                include_breadcrumb=include_breadcrumb,
            )
        )
        for concept in concepts
    }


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
    results_by_concept_path = await _chunk_concepts(
        chunker,
        page_concepts if embeds_every_sentence else ordered_concepts,
        bundle.knowledge_base_id,
        include_breadcrumb=request.chunking.include_breadcrumb,
    )
    knowledge_base_summary = (
        None if embeds_every_sentence else _size_summary(list(results_by_concept_path.values()))
    )
    return ChunkingPreview(
        knowledge_base_id=bundle.knowledge_base_id,
        chunking=request.chunking,
        page=page,
        page_count=page_count,
        documents_per_page=documents_per_page,
        total_documents=len(ordered_concepts),
        documents=[
            _document_preview(concept, results_by_concept_path[concept.path].chunks)
            for concept in page_concepts
        ],
        outline=[
            DocumentOutline(
                concept_path=concept.path,
                title=concept.title,
                characters=len(concept.body),
                chunks=(
                    len(results_by_concept_path[concept.path].chunks)
                    if concept.path in results_by_concept_path
                    else None
                ),
                reads_knowledge_base_parse=concept.asset_path in asset_paths_without_variant,
            )
            for concept in ordered_concepts
        ],
        knowledge_base_summary=knowledge_base_summary,
    )

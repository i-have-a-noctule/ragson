from collections.abc import Mapping

from rag_sdk.chunking.base import Chunker
from rag_sdk.chunking.schemas import ChunkerName, ChunkingRequest, ChunkingResult, ContentKind
from rag_sdk.knowledge.schemas import ConceptDoc
from rag_sdk.tables.schemas import table_ids_of


def content_kind_of(concept: ConceptDoc) -> ContentKind:
    has_table_source = bool(table_ids_of(source.resource for source in concept.sources))
    return ContentKind.TABLE_PROFILE if has_table_source else ContentKind.PROSE


class ChunkerRouter:
    def __init__(self, *, routes: Mapping[ContentKind, Chunker], fallback: Chunker) -> None:
        self._routes = dict(routes)
        self._fallback = fallback

    @property
    def name(self) -> ChunkerName:
        return self._fallback.name

    def chunk(self, request: ChunkingRequest) -> ChunkingResult:
        chunker = self._routes.get(content_kind_of(request.concept), self._fallback)
        return chunker.chunk(request)

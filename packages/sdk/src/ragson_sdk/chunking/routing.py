from collections.abc import Mapping

from ragson_sdk.chunking.base import Chunker
from ragson_sdk.chunking.schemas import ChunkerName, ChunkingRequest, ChunkingResult, ContentKind
from ragson_sdk.conversion.errors import UnsupportedDocumentFormatError
from ragson_sdk.conversion.formats import TABULAR_FORMATS, detect_document_format
from ragson_sdk.knowledge.schemas import ConceptDoc
from ragson_sdk.tables.schemas import TabularStrategy, table_ids_of

TABLE_KIND_OF_STRATEGY: Mapping[TabularStrategy, ContentKind] = {
    TabularStrategy.TABLE_PROFILES: ContentKind.TABLE_PROFILE,
    TabularStrategy.ROWS_AS_TEXT: ContentKind.TABLE_ROWS,
}


def _is_tabular_asset(asset_path: str | None) -> bool:
    if asset_path is None:
        return False
    try:
        return detect_document_format(asset_path) in TABULAR_FORMATS
    except UnsupportedDocumentFormatError:
        return False


def content_kind_of(concept: ConceptDoc, strategy: TabularStrategy) -> ContentKind:
    if _is_tabular_asset(concept.asset_path):
        return TABLE_KIND_OF_STRATEGY[strategy]
    has_table_source = bool(table_ids_of(source.resource for source in concept.sources))
    return ContentKind.PROFILE_CONCEPT if has_table_source else ContentKind.PROSE


class ChunkerRouter:
    def __init__(
        self,
        *,
        routes: Mapping[ContentKind, Chunker],
        fallback: Chunker,
        strategy: TabularStrategy,
    ) -> None:
        self._routes = dict(routes)
        self._fallback = fallback
        self._strategy = strategy

    @property
    def name(self) -> ChunkerName:
        # The fallback is the chunker the index chose; the table chunkers are only routes.
        return ChunkerName(self._fallback.name)

    async def chunk(self, request: ChunkingRequest) -> ChunkingResult:
        chunker = self._routes.get(content_kind_of(request.concept, self._strategy), self._fallback)
        return await chunker.chunk(request)

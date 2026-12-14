from collections.abc import Callable, Generator, Mapping, Sequence
from contextlib import aclosing, contextmanager
from typing import override

from pydantic import JsonValue

from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.integrations.search_engine.documents import (
    CHUNK_FIELD,
    LEXICAL_INDEX_PREFIX,
    STORED_CHUNK_PROPERTIES,
    chunk_from_hit,
    filter_clauses,
    stored_fields_of,
)
from ragson_sdk.integrations.search_engine.errors import SearchIndexNotFoundError
from ragson_sdk.integrations.search_engine.gateway import SearchEngineGateway
from ragson_sdk.integrations.search_engine.schemas import SearchDocument
from ragson_sdk.lexical.schemas import TextLanguage
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.lexical_stores.errors import (
    LexicalCollectionNotFoundError,
    LexicalStoreOperationError,
)
from ragson_sdk.lexical_stores.schemas import (
    LexicalCollection,
    LexicalCollectionManifest,
    LexicalColumnWeights,
    LexicalDeletionRequest,
    LexicalMatch,
    LexicalSearchRequest,
    LexicalUpsertRequest,
)
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.catalog import stable_point_id
from ragson_sdk.vector_stores.records import current_timestamp

LANGUAGE_FIELD = "language"
MANIFEST_FIELD = "manifest_json"
TEXT_COLUMN = "text"
HEADING_COLUMN = "heading"
TITLE_COLUMN = "title"
CHUNK_ANALYZER = "chunk_text"
# The same text analysis as SQLite FTS5 (`unicode61 remove_diacritics 2`, with `porter` for
# English), so a BM25 comparison shows the engine and not the tokenizer.
TOKEN_SEPARATORS = r"[^\p{L}\p{N}\p{Co}]+"
COMBINING_DIACRITICS = r"[̀-ͯ]"
FOLDING_FILTERS = ("lowercase", "asciifolding")
TOKEN_FILTERS: Mapping[TextLanguage, tuple[str, ...]] = {
    TextLanguage.ENGLISH: (*FOLDING_FILTERS, "porter_stem"),
    TextLanguage.SPANISH: FOLDING_FILTERS,
    TextLanguage.NONE: FOLDING_FILTERS,
}


def index_name_of(collection: str) -> str:
    return f"{LEXICAL_INDEX_PREFIX}{collection}"


def _index_settings(language: TextLanguage) -> JsonObject:
    return {
        "analysis": {
            "char_filter": {
                "strip_diacritics": {
                    "type": "pattern_replace",
                    "pattern": COMBINING_DIACRITICS,
                    "replacement": "",
                }
            },
            "tokenizer": {"words": {"type": "pattern", "pattern": TOKEN_SEPARATORS}},
            "analyzer": {
                CHUNK_ANALYZER: {
                    "type": "custom",
                    "char_filter": ["strip_diacritics"],
                    "tokenizer": "words",
                    "filter": list(TOKEN_FILTERS[language]),
                }
            },
        }
    }


def _index_mappings(language: TextLanguage) -> JsonObject:
    searched_column: JsonObject = {"type": "text", "analyzer": CHUNK_ANALYZER}
    return {
        "dynamic": False,
        "_meta": {LANGUAGE_FIELD: language.value},
        "properties": {
            **STORED_CHUNK_PROPERTIES,
            TEXT_COLUMN: searched_column,
            HEADING_COLUMN: searched_column,
            TITLE_COLUMN: searched_column,
        },
    }


def _searched_columns(column_weights: LexicalColumnWeights) -> list[JsonValue]:
    return [
        f"{column_name}^{weight}"
        for column_name, weight in (
            (TEXT_COLUMN, column_weights.text),
            (HEADING_COLUMN, column_weights.heading),
            (TITLE_COLUMN, column_weights.title),
        )
        if weight > 0
    ]


def _document(chunk: Chunk) -> SearchDocument:
    return SearchDocument(
        document_id=stable_point_id(chunk.chunk_id),
        source={
            **stored_fields_of(chunk),
            TEXT_COLUMN: chunk.search_text,
            HEADING_COLUMN: chunk.heading_path,
            TITLE_COLUMN: chunk.concept.title,
        },
    )


@contextmanager
def _existing_collection(collection: str) -> Generator[None, None, None]:
    try:
        yield
    except SearchIndexNotFoundError as error:
        raise LexicalCollectionNotFoundError(collection=collection) from error


class SearchEngineLexicalStore(LexicalStore):
    def __init__(
        self,
        *,
        build_gateway: Callable[[], SearchEngineGateway],
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        try:
            self._gateway = build_gateway()
        except (*self.vendor_errors, ValueError) as error:
            raise LexicalStoreOperationError(
                client=type(self).__name__, operation="connect", cause=str(error)
            ) from error

    @override
    async def _connect(self) -> None:
        await self._gateway.version()

    @override
    async def _ping(self) -> bool:
        return await self._gateway.ping()

    @override
    async def _server_version(self) -> str | None:
        return await self._gateway.version()

    @override
    async def _close(self) -> None:
        await self._gateway.close()

    @override
    async def _upsert(self, request: LexicalUpsertRequest) -> None:
        index = index_name_of(request.collection)
        metadata = await self._gateway.metadata_of(index)
        if metadata is None:
            metadata = {LANGUAGE_FIELD: request.language.value}
            await self._gateway.create_index(
                index,
                settings=_index_settings(request.language),
                mappings=_index_mappings(request.language),
            )
        if request.chunks:
            failures = await self._gateway.write(
                index, [_document(chunk) for chunk in request.chunks]
            )
            await self._gateway.refresh(index)
            self._raise_on_failures("upsert", failures)
        if request.manifest is not None:
            await self._gateway.write_metadata(
                index, {**metadata, MANIFEST_FIELD: request.manifest.model_dump_json()}
            )

    @override
    async def _search(self, request: LexicalSearchRequest) -> Sequence[LexicalMatch]:
        searched_columns = _searched_columns(request.column_weights)
        if not searched_columns:
            return ()
        body: JsonObject = {
            "query": {
                "bool": {
                    "must": [
                        {
                            "multi_match": {
                                "query": request.query,
                                "type": "most_fields",
                                "fields": searched_columns,
                            }
                        }
                    ],
                    "filter": filter_clauses(request.concept_filter, now=current_timestamp()),
                }
            },
            "size": request.top_k,
            "_source": [CHUNK_FIELD],
        }
        with _existing_collection(request.collection):
            hits = await self._gateway.search(index_name_of(request.collection), body)
        return [LexicalMatch(chunk=chunk_from_hit(hit), relevance=hit.score) for hit in hits]

    @override
    async def _chunks(self, collection: str) -> tuple[Chunk, ...]:
        body: JsonObject = {"query": {"match_all": {}}, "_source": [CHUNK_FIELD]}
        with _existing_collection(collection):
            async with aclosing(self._gateway.scan(index_name_of(collection), body)) as hits:
                return tuple([chunk_from_hit(hit) async for hit in hits])

    @override
    async def _delete_chunks(self, request: LexicalDeletionRequest) -> None:
        index = index_name_of(request.collection)
        with _existing_collection(request.collection):
            failures = await self._gateway.delete(
                index, [stable_point_id(chunk_id) for chunk_id in request.chunk_ids]
            )
            await self._gateway.refresh(index)
        self._raise_on_failures("delete_chunks", failures)

    @override
    async def _clear_manifest(self, collection: str) -> None:
        metadata = await self._metadata_of(collection)
        await self._gateway.write_metadata(
            index_name_of(collection), {LANGUAGE_FIELD: metadata[LANGUAGE_FIELD]}
        )

    @override
    async def _delete_collection(self, collection: str) -> None:
        await self._gateway.delete_index(index_name_of(collection))

    @override
    async def _describe_collection(self, collection: str) -> LexicalCollection:
        metadata = await self._metadata_of(collection)
        manifest_json = metadata.get(MANIFEST_FIELD)
        with _existing_collection(collection):
            chunk_count = await self._gateway.count(index_name_of(collection))
        return LexicalCollection(
            name=collection,
            language=TextLanguage(str(metadata[LANGUAGE_FIELD])),
            chunk_count=chunk_count,
            manifest=LexicalCollectionManifest.model_validate_json(manifest_json)
            if isinstance(manifest_json, str)
            else None,
        )

    @override
    async def _list_collections(self) -> Sequence[str]:
        return [
            index.removeprefix(LEXICAL_INDEX_PREFIX)
            for index in await self._gateway.index_names(f"{LEXICAL_INDEX_PREFIX}*")
        ]

    async def _metadata_of(self, collection: str) -> JsonObject:
        metadata = await self._gateway.metadata_of(index_name_of(collection))
        if metadata is None:
            raise LexicalCollectionNotFoundError(collection=collection)
        return metadata

    def _raise_on_failures(self, operation: str, failures: tuple[str, ...]) -> None:
        if failures:
            raise LexicalStoreOperationError(
                client=type(self).__name__,
                operation=operation,
                cause=f"rejected {len(failures)} chunks: {failures[0]}",
            )

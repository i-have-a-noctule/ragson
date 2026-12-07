from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from functools import partial
from typing import override

from rag_sdk.chunks.building import retrieved
from rag_sdk.chunks.schemas import ConceptFilter, RetrievedChunk
from rag_sdk.core.latency import measure_latency
from rag_sdk.lexical.base import LexicalScorer
from rag_sdk.lexical.schemas import TextLanguage
from rag_sdk.lexical.tokenization import tokenize
from rag_sdk.retrieval.base import Retriever
from rag_sdk.retrieval.lexical_index import LexicalIndex, LexicalIndexCache
from rag_sdk.retrieval.schemas import (
    LexicalIndexKey,
    Ranking,
    RetrievalRequest,
    RetrieverName,
)
from rag_sdk.tracing.base import TracingRuntime
from rag_sdk.vector_stores.base import VectorStore
from rag_sdk.vector_stores.naming import CollectionNamer
from rag_sdk.vector_stores.schemas import ChunkFetchRequest


@dataclass(frozen=True, slots=True)
class _LexicalSearch:
    knowledge_base_id: str
    language: TextLanguage
    tokenized_query: list[str]


class BM25Retriever(Retriever):
    name = RetrieverName.BM25

    def __init__(
        self,
        *,
        vector_store: VectorStore,
        collection_namer: CollectionNamer,
        lexical_index_cache: LexicalIndexCache,
        scorer: LexicalScorer,
        text_languages: Mapping[str, TextLanguage] | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._vector_store = vector_store
        self._collection_namer = collection_namer
        self._lexical_index_cache = lexical_index_cache
        self._scorer = scorer
        self._text_languages = text_languages or {}

    @override
    def _retrieve(self, request: RetrievalRequest) -> Ranking:
        searches = [
            self._search_for(knowledge_base_id, request.query)
            for knowledge_base_id in request.knowledge_base_ids
        ]
        searches_with_terms = [search for search in searches if search.tokenized_query]
        if not searches_with_terms:
            return Ranking(candidates=())
        with measure_latency("document_fetch"):
            indexed_searches = [
                (search, self._index_for(search, request.index_id))
                for search in searches_with_terms
            ]
        with measure_latency("lexical_scoring"):
            candidates = tuple(
                chunk
                for search, index in indexed_searches
                if index is not None
                for chunk in _ranked_by_normalized_bm25(
                    index, search.tokenized_query, request.top_k, request.concept_filter
                )
            )
        return Ranking(candidates=candidates)

    def _search_for(self, knowledge_base_id: str, query: str) -> _LexicalSearch:
        language = self._text_languages.get(knowledge_base_id, TextLanguage.ENGLISH)
        return _LexicalSearch(
            knowledge_base_id=knowledge_base_id,
            language=language,
            tokenized_query=tokenize(query, language),
        )

    def _index_for(self, search: _LexicalSearch, index_id: str) -> LexicalIndex | None:
        collection = self._collection_namer.collection_for(search.knowledge_base_id, index_id)
        described_collection = self._vector_store.describe_collection(collection)
        if described_collection is None or described_collection.manifest is None:
            return None
        cache_key = LexicalIndexKey(
            collection=collection,
            ingested_at=described_collection.manifest.last_ingested_at,
            config=self._scorer.config,
            scorer=self._scorer.name,
            language=search.language,
        )
        return self._lexical_index_cache.get_or_build(
            cache_key, partial(self._build_index, collection, search.language)
        )

    def _build_index(self, collection: str, language: TextLanguage) -> LexicalIndex | None:
        stored_chunks = self._vector_store.fetch(ChunkFetchRequest(collection=collection))
        if not stored_chunks:
            return None
        return LexicalIndex.for_chunks(stored_chunks, scorer=self._scorer, language=language)


def _ranked_by_normalized_bm25(
    index: LexicalIndex,
    tokenized_query: list[str],
    top_k: int,
    concept_filter: ConceptFilter | None,
) -> list[RetrievedChunk]:
    scores = index.scores(tokenized_query)
    now = datetime.now(UTC)
    allowed_positions = [
        position
        for position, chunk in enumerate(index.chunks)
        if concept_filter is None or concept_filter.matches(chunk.concept, now=now)
    ]
    maximum_score = max((scores[position] for position in allowed_positions), default=0.0)
    if maximum_score <= 0:
        return []
    ranked_positions = sorted(allowed_positions, key=scores.__getitem__, reverse=True)
    return [
        retrieved(index.chunks[position], score=scores[position] / maximum_score)
        for position in ranked_positions[:top_k]
        if scores[position] > 0
    ]

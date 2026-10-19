# Retrieval Implementation

## Overview

Turn `Retriever` into a template-method ABC with `retrieve(RetrievalRequest) -> RetrievalResult`, move every tuning knob into constructor configs, normalize every retriever's scores to `[0, 1]`, and absorb the two ad-hoc fusion paths (`RAGStrategy.retrieve_hybrid_fused`, `multi_query._retrieve_ranked_lists_for_queries` + `_fuse_query_results`) into `HybridRetriever` and a new `QueryExpansionRetriever`.

## Files to Modify/Create

- `rag_sdk/retrieval/base.py` — `Retriever` ABC.
- `rag_sdk/retrieval/schemas.py` — `RetrieverName`, `RetrievalRequest`, `RetrievalResult`, `Ranking`, `RankedList`, details union, `BM25Config`, `HybridRetrievalConfig`, `GraphRetrievalConfig`, `QueryExpansionConfig`. Delete `BM25Weights`, `GraphRetrieval`.
- `rag_sdk/retrieval/errors.py` — `RetrievalError` root; `EmbeddingDimensionMismatchError(RetrievalError)` gets keyword-only `__init__(*, collection, indexed_dimensions, query_dimensions)`.
- `rag_sdk/retrieval/rank_fusion.py` (new) — normalized RRF.
- `rag_sdk/retrieval/lexical_index.py` (new) — `LexicalIndex`, `LexicalIndexCache`, `tokenize`.
- `rag_sdk/retrieval/vector.py` (was `vector_retriever.py`), `bm25.py` (was `bm25_retriever.py`), `hybrid.py` (was `hybrid_retriever.py`), `graph.py` (was `graph_retriever.py`), `query_expansion.py` (new).
- `rag_sdk/strategies/schemas.py` — `DEFAULT_*` retrieval constants move to `rag_sdk/retrieval/schemas.py` (retrieval must not import strategies; today `hybrid_retriever.py:4`, `bm25_retriever.py:11`, `graph_retriever.py:5` import `domain.strategies.schemas`).
- Callers: `rag_server/composition.py:189-235`, `rag_sdk/strategies/*` (rewritten in module 08), `tests/conftest.py:575-578`, `tests/test_graph_retriever.py`, `tests/test_rank_fusion.py`, `tests/test_multi_query.py`.

## Implementation Guidelines

### Schemas

```python
# rag_sdk/retrieval/schemas.py
DEFAULT_RANK_FUSION_SMOOTHING_CONSTANT = 60
DEFAULT_BM25_TERM_FREQUENCY_SATURATION = 1.5
DEFAULT_BM25_LENGTH_NORMALIZATION = 0.75
DEFAULT_GRAPH_SEED_CHUNK_COUNT = ...      # copy current values from domain/strategies/schemas.py
DEFAULT_GRAPH_MAX_HOPS = ...
DEFAULT_GRAPH_NEIGHBOR_SCORE_DECAY = ...


class RetrieverName(StrEnum):
    VECTOR = "vector"
    BM25 = "bm25"
    HYBRID = "hybrid"
    GRAPH = "graph"
    QUERY_EXPANSION = "query_expansion"


class RetrievalRequest(FrozenModel):
    query: str = Field(min_length=1)
    knowledge_base_ids: tuple[str, ...] = Field(min_length=1)
    top_k: int = Field(gt=0)
    index_id: str = DEFAULT_INDEX_ID


class RankedList(FrozenModel):
    label: str
    chunks: tuple[RetrievedChunk, ...]


class FusionDetails(FrozenModel):
    kind: Literal["fusion"] = "fusion"
    smoothing_constant: int
    ranked_lists: tuple[RankedList, ...]


class QueryExpansionDetails(FrozenModel):
    kind: Literal["query_expansion"] = "query_expansion"
    requested_variants: int
    variants: tuple[str, ...]
    fusion: FusionDetails


class GraphExpansionDetails(FrozenModel):
    kind: Literal["graph_expansion"] = "graph_expansion"
    seed_paths: tuple[str, ...]
    expanded_nodes: int
    links: int
    max_hops: int
    neighbor_score_decay: float


RetrievalDetails = Annotated[
    FusionDetails | QueryExpansionDetails | GraphExpansionDetails, Field(discriminator="kind")
]


class Ranking(FrozenModel):
    candidates: tuple[RetrievedChunk, ...]
    details: RetrievalDetails | None = None
    usage: ModelUsage = ModelUsage()


class RetrievalResult(FrozenModel):
    retriever: RetrieverName
    chunks: tuple[RetrievedChunk, ...]
    candidates: tuple[RetrievedChunk, ...]
    details: RetrievalDetails | None = None
    usage: ModelUsage = ModelUsage()


class BM25Config(FrozenModel):
    term_frequency_saturation: float = Field(default=DEFAULT_BM25_TERM_FREQUENCY_SATURATION, gt=0)
    length_normalization: float = Field(default=DEFAULT_BM25_LENGTH_NORMALIZATION, ge=0, le=1)


class HybridRetrievalConfig(FrozenModel):
    rank_fusion_smoothing_constant: int = Field(default=DEFAULT_RANK_FUSION_SMOOTHING_CONSTANT, gt=0)
    candidate_count_per_retriever: int = Field(gt=0)


class GraphRetrievalConfig(FrozenModel):
    seed_chunk_count_per_knowledge_base: int = Field(default=DEFAULT_GRAPH_SEED_CHUNK_COUNT, gt=0)
    max_hops: int = Field(default=DEFAULT_GRAPH_MAX_HOPS, ge=1)
    neighbor_score_decay: float = Field(default=DEFAULT_GRAPH_NEIGHBOR_SCORE_DECAY, gt=0, le=1)


class QueryExpansionConfig(FrozenModel):
    variant_count: int = Field(gt=0)
    include_original_query: bool = True
    candidate_count_per_query: int = Field(gt=0)
    rank_fusion_smoothing_constant: int = Field(default=DEFAULT_RANK_FUSION_SMOOTHING_CONSTANT, gt=0)
```

Copy the exact default values and `Field` bounds from the current `domain/strategies/schemas.py` constants/fields; do not invent new bounds where the strategy parameters already define them (the strategy parameter models in module 08 reference these defaults).

### `Retriever` ABC

```python
# rag_sdk/retrieval/base.py
class Retriever(Component):
    family: ClassVar[str] = "retrieval"
    name: ClassVar[RetrieverName]

    @final
    def retrieve(self, request: RetrievalRequest) -> RetrievalResult:
        span = SpanRequest(
            name=self.span_name(self.name),
            input=request.query,
            metadata={"component": self.name, "knowledge_base_ids": list(request.knowledge_base_ids), "top_k": request.top_k, "index_id": request.index_id},
        )
        with self._tracing.span(span) as observation:
            ranking = self._retrieve(request)
            candidates = ranked_by_relevance(ranking.candidates)
            ensure_unit_interval_scores(candidates, component=self.name)
            result = RetrievalResult(
                retriever=self.name,
                chunks=candidates[: request.top_k],
                candidates=candidates,
                details=ranking.details,
                usage=ranking.usage,
            )
            observation.update(ObservationUpdate(metadata=retrieval_payload(result), usage=observation_usage(result.usage)))
            return result

    @abstractmethod
    def _retrieve(self, request: RetrievalRequest) -> Ranking: ...
```

- Span name `retrieval.<name>` (e.g. `retrieval.vector`) replaces `retrieve.vector` / `retrieve.bm25` / `graph.seed|expand|rank`.
- `retrieval_payload(result) -> JsonObject` in `rag_sdk/tracing/payloads.py`: `{"retrieved": len(chunks), "candidates": len(candidates), "chunks": chunks_payload(chunks), "score_stats": score_stats(...)}`.
- Candidates are deduplicated by `chunk_id` inside each implementation (fusion keeps the first occurrence, as today).

### `rank_fusion.py`

```python
def fuse_by_reciprocal_rank(
    ranked_lists: Sequence[Sequence[RetrievedChunk]], smoothing_constant: int
) -> tuple[RetrievedChunk, ...]:
    if not ranked_lists:
        return ()
    maximum_fused_score = len(ranked_lists) / (smoothing_constant + 1)
    fused_scores: dict[str, float] = {}
    chunks_by_id: dict[str, RetrievedChunk] = {}
    for ranked_list in ranked_lists:
        for rank, chunk in enumerate(ranked_list, start=1):
            fused_scores[chunk.chunk_id] = fused_scores.get(chunk.chunk_id, 0.0) + 1.0 / (smoothing_constant + rank)
            chunks_by_id.setdefault(chunk.chunk_id, chunk)
    return ranked_by_relevance(
        chunk.model_copy(update={"score": fused_scores[chunk.chunk_id] / maximum_fused_score})
        for chunk in chunks_by_id.values()
    )
```

Dividing by `len(lists) / (k + 1)` (a chunk ranked first in every list) puts fused scores in `(0, 1]` without changing the order. Ordering is identical to today, so existing rank-fusion tests keep their order assertions (score values change).

### `VectorRetriever` (`vector.py`)

```python
class VectorRetriever(Retriever):
    name = RetrieverName.VECTOR

    def __init__(self, *, embedding_model: EmbeddingModel, vector_store: VectorStore, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._embedding_model = embedding_model
        self._vector_store = vector_store
        self._collection_namer = CollectionNamer(embedding_model_name=embedding_model.model_name)

    @override
    def _retrieve(self, request: RetrievalRequest) -> Ranking:
        with measure_latency("query_embedding"):
            embedding = self._embedding_model.embed(EmbeddingRequest(texts=(request.query,), input_type="query"))
        query_vector = embedding.vectors[0]
        with measure_latency("vector_search"):
            matches = [
                chunk
                for knowledge_base_id in request.knowledge_base_ids
                for chunk in self._query_knowledge_base(knowledge_base_id, request, query_vector)
            ]
        return Ranking(candidates=tuple(matches), usage=embedding.usage)
```

`_query_knowledge_base` = dimension check (`describe_collection(...).manifest.embedding_dimensions` vs `len(query_vector)`, raising `EmbeddingDimensionMismatchError`) + `vector_store.query(VectorQueryRequest(...))`. Scores are already `[0, 1]` (vector store base).

### `BM25Retriever` (`bm25.py`) + `LexicalIndexCache`

```python
# rag_sdk/retrieval/lexical_index.py
TOKEN_PATTERN = re.compile(r"\w+", re.UNICODE)


def tokenize(text: str) -> list[str]: ...           # unchanged


class LexicalIndex(FrozenModel):  # arbitrary_types_allowed for BM25Okapi
    model_config = ConfigDict(frozen=True, arbitrary_types_allowed=True)

    scorer: BM25Okapi
    chunks: tuple[Chunk, ...]


class LexicalIndexKey(FrozenModel):
    collection: str
    ingested_at: datetime
    config: BM25Config


class LexicalIndexCache:
    def __init__(self, *, maximum_entries: int = DEFAULT_LEXICAL_INDEX_CACHE_ENTRIES) -> None:
        self._indexes: OrderedDict[LexicalIndexKey, LexicalIndex] = OrderedDict()
        self._lock = Lock()

    def get_or_build(self, key: LexicalIndexKey, build: Callable[[], LexicalIndex | None]) -> LexicalIndex | None: ...
```

- `DEFAULT_LEXICAL_INDEX_CACHE_ENTRIES = 32`. The cache is bounded (LRU) and thread-safe — today's `_index_cache` dict on the retriever grows forever. One `LexicalIndexCache` instance is created by the composition root and shared by every per-query `BM25Retriever`.
- `BM25Retriever(*, vector_store: VectorStore, collection_namer: CollectionNamer, lexical_index_cache: LexicalIndexCache, config: BM25Config = BM25Config(), tracing=None)`.
- `_retrieve`: tokenize query (empty → `Ranking(candidates=())`), for each knowledge base: `describe_collection` (missing manifest → skip), key `(collection, manifest.last_ingested_at, config)`, `get_or_build` with `vector_store.fetch(ChunkFetchRequest(collection=...))` + `BM25Okapi(..., k1=config.term_frequency_saturation, b=config.length_normalization)`; rank with BM25 and **normalize per knowledge base by that knowledge base's maximum score** (`score / max_score`, positive scores only), then concatenate (base orders). This replaces the per-knowledge-base RRF (`bm25_retriever.py:115-117`), which produced RRF values rather than BM25 relevance.
- Delete `rank_fusion_smoothing_constant` and `embedding_model_name` constructor args.

### `HybridRetriever` (`hybrid.py`)

```python
class HybridRetriever(Retriever):
    name = RetrieverName.HYBRID

    def __init__(self, *, retrievers: Sequence[Retriever], config: HybridRetrievalConfig, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._retrievers = tuple(retrievers)
        self._config = config

    @override
    def _retrieve(self, request: RetrievalRequest) -> Ranking:
        component_request = request.model_copy(update={"top_k": self._config.candidate_count_per_retriever})
        results = [retriever.retrieve(component_request) for retriever in self._retrievers]
        with measure_latency("candidate_ranking"):
            fused = fuse_by_reciprocal_rank([result.chunks for result in results], self._config.rank_fusion_smoothing_constant)
        return Ranking(
            candidates=fused,
            details=FusionDetails(
                smoothing_constant=self._config.rank_fusion_smoothing_constant,
                ranked_lists=tuple(RankedList(label=result.retriever, chunks=result.chunks) for result in results),
            ),
            usage=functools.reduce(ModelUsage.plus, (result.usage for result in results), ModelUsage()),
        )
```

`retriever_names` and `retrieve_ranked_lists` are deleted (no external callers).

### `QueryExpansionRetriever` (`query_expansion.py`)

Port of `multi_query.py` `generate_query_variants` + `_retrieve_ranked_lists_for_queries` + `_fuse_query_results`:

```python
class QueryExpansionRetriever(Retriever):
    name = RetrieverName.QUERY_EXPANSION

    def __init__(self, *, language_model: LanguageModel, base_retriever: Retriever, config: QueryExpansionConfig, tracing=None) -> None: ...

    @override
    def _retrieve(self, request: RetrievalRequest) -> Ranking:
        with measure_latency("query_rewriting"):
            variants, expansion_usage = self._query_variants(request.query)
        query_texts = (request.query, *variants) if self._config.include_original_query else variants
        results = [
            self._base_retriever.retrieve(request.model_copy(update={"query": query_text, "top_k": self._config.candidate_count_per_query}))
            for query_text in query_texts
        ]
        with measure_latency("candidate_ranking"):
            fused = fuse_by_reciprocal_rank([result.chunks for result in results], self._config.rank_fusion_smoothing_constant)
        return Ranking(candidates=fused, details=QueryExpansionDetails(...), usage=...)
```

`_query_variants` keeps `VARIANTS_SYSTEM_PROMPT`, `build_variants_prompt`, the `JsonOutputParseError` fallback to `[query]` (logged as `query_expansion_fallback_applied` with `requested_count`) — this fallback is part of the retriever's documented behaviour and the result carries it (`QueryExpansionDetails.variants == ()`), so it is state, not log-and-forget. `RankedList.label` = the query text for each list.

### `GraphRetriever` (`graph.py`)

- Constructor: `GraphRetriever(*, seed_retriever: Retriever, vector_store: VectorStore, graph_store: GraphStore, collection_namer: CollectionNamer, config: GraphRetrievalConfig = GraphRetrievalConfig(), tracing=None)` — `seed_retriever` is any `Retriever` (was concrete `VectorRetriever`).
- `_retrieve` = old `retrieve_with_details` body; inner spans `graph.seed` / `graph.expand` / `graph.rank` are removed (the base span covers the operation; graph expansion facts go to `GraphExpansionDetails`); `measure_latency` calls stay.
- Seeds: `seed_retriever.retrieve(RetrievalRequest(..., top_k=config.seed_chunk_count_per_knowledge_base * len(knowledge_base_ids)))`; seed chunks get `signals.graph_hops = 0`.
- Neighbours: `vector_store.fetch(ChunkFetchRequest(collection=..., concept_paths=tuple(hops_by_path)))` returns `Chunk`s → build `RetrievedChunk(**chunk.model_dump(), score=max_seed_score * decay ** hops, signals=ChunkSignals(graph_hops=hops))`; unknown hops → score `0.0`, `graph_hops=None` (unchanged semantics). Scores stay in `[0, 1]` because seeds are `[0, 1]` and decay `≤ 1`.
- `graph_store.neighborhood(NeighborhoodRequest(...))`; `len(neighborhood.links)` replaces `edges`.
- `GraphExpansionDetails.seed_paths` keeps the `"{knowledge_base_id}/{path}"` format.

## Dependencies

- Modules 02–05.

## Integration Notes

- Strategies (module 08) only see `Retriever`; `KnowledgeGraphRAGStrategy` reads `GraphExpansionDetails` from `result.details` for its trace steps; hybrid strategies read `FusionDetails.ranked_lists` for the `retrieve.<label>` trace steps that the frontend walkthrough shows.
- `rag_server/application/strategies/factory.py` (module 13) builds retrievers per query from strategy parameters:
  - `simple` → `VectorRetriever`
  - `hybrid_bm25` / `hybrid_bm25_rerank` / `evidence_judge` → `HybridRetriever([VectorRetriever, BM25Retriever(config=BM25Config(...))], HybridRetrievalConfig(...))`
  - `multi_query` → `QueryExpansionRetriever(base_retriever=VectorRetriever, ...)`
  - `knowledge_graph` → `GraphRetriever(seed_retriever=VectorRetriever, ...)`
  - `agentic` search tool → `HybridRetriever` with default configs.

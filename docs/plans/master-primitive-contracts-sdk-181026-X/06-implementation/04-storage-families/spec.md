# Storage Families Implementation (vector stores, graph stores)

## Overview

Turn `VectorStore` and `GraphStore` into `ManagedClient` ABCs with request-DTO operations, uniform missing-collection semantics, vendor-error wrapping, cosine-normalized `[0, 1]` scores, a typed `CollectionManifest` replacing the stringly `CollectionInfo.metadata`, and a lossless chunk record format. Rewrite the six adapters as hook implementations.

## Files to Modify/Create

- `rag_sdk/vector_stores/base.py` — `VectorStore(ManagedClient)` only (naming helpers and `*_METADATA_KEY` constants leave this file).
- `rag_sdk/vector_stores/schemas.py` — `VectorStoreName`, `DistanceMetric`, `CollectionManifest`, `VectorCollection`, `VectorUpsertRequest`, `VectorQueryRequest`, `VectorMatch`, `ChunkFetchRequest`, `ChunkDeletionRequest`. Delete `CollectionInfo`; move `GraphNode`, `GraphEdge`, `GraphNeighborhood` to `graph_stores/schemas.py`.
- `rag_sdk/vector_stores/errors.py` — `VectorStoreError`, `VectorStoreOperationError`, `CollectionNotFoundError` (SDK-internal; never escapes the base), `VectorStoreWriteError(VectorStoreOperationError)`.
- `rag_sdk/vector_stores/naming.py` (new) — `CollectionNamer` + the five naming functions from `stores/base.py:28-52`.
- `rag_sdk/vector_stores/records.py` (was `chunk_records.py`) — `StoredChunkRecord`, `chunk_to_record`, `chunk_from_record`.
- `rag_sdk/vector_stores/catalog.py` — unchanged constants + `stable_point_id`; add `manifest_json`/`manifest_from_json` helpers used by the four catalog-based adapters.
- `rag_sdk/vector_stores/metadata.py` — delete (replaced by `CollectionManifest`).
- `rag_sdk/graph_stores/{base,schemas,errors}.py` (new).
- `rag_sdk/integrations/{chroma,qdrant,pgvector,pinecone,weaviate}/vector_store.py` — rewrite to hooks.
- `rag_sdk/integrations/neo4j/graph_store.py` — rewrite to hooks.
- Callers of every store method (exploration T3 list: `pipeline.py`, `knowledge_bases/service.py`, `indexes/service.py`, `bootstrap.py`, `vector_retriever.py`, `bm25_retriever.py`, `graph_retriever.py`, `agentic_tools.py`, `api/health.py`, both `connection_testing.py`, `application/infrastructure/factory.py`).
- `tests/conftest.py` `FakeVectorStore`, `FakeGraphStore`, and their subclasses in `test_api_e2e.py`/`test_bootstrap.py`; `RecordingClient` in `test_infrastructure.py` — subclass the ABCs (implement hooks; `_server_version` returns `None`).

## Implementation Guidelines

### Schemas

```python
# rag_sdk/vector_stores/schemas.py
class VectorStoreName(StrEnum):
    CHROMA = "chroma"
    QDRANT = "qdrant"
    PGVECTOR = "pgvector"
    PINECONE = "pinecone"
    WEAVIATE = "weaviate"


DistanceMetric = Literal["cosine"]


class CollectionManifest(FrozenModel):
    embedding_model: str
    embedding_provider_type: str
    embedding_dimensions: int = Field(gt=0)
    index_id: str = DEFAULT_INDEX_ID
    distance_metric: DistanceMetric = "cosine"
    chunking: ChunkingConfig
    last_ingested_at: datetime
    last_report: IngestionReport | None = None


class VectorCollection(FrozenModel):
    name: str
    chunk_count: int = Field(ge=0)
    manifest: CollectionManifest | None = None


class VectorUpsertRequest(FrozenModel):
    collection: str
    chunks: tuple[Chunk, ...]
    vectors: tuple[tuple[float, ...], ...]
    manifest: CollectionManifest | None = None

    @model_validator(mode="after")
    def one_vector_per_chunk(self) -> Self: ...   # raises ValueError (pydantic validator idiom)


class VectorQueryRequest(FrozenModel):
    collection: str
    vector: tuple[float, ...] = Field(min_length=1)
    top_k: int = Field(gt=0)


class VectorMatch(FrozenModel):
    chunk: Chunk
    cosine_similarity: float = Field(ge=-1.0, le=1.0)


class ChunkFetchRequest(FrozenModel):
    collection: str
    concept_paths: tuple[str, ...] | None = None


class ChunkDeletionRequest(FrozenModel):
    collection: str
    chunk_ids: tuple[str, ...]
```

`ChunkingConfig` comes from `rag_sdk.chunking.schemas`, `IngestionReport` from `rag_sdk.ingestion.schemas` (moved there in this module from `chunking/schemas.py`; `IngestionReport.chunker: ChunkerName`, `ingested_at: datetime` — typed instead of `str`). To avoid import cycles, schemas modules never import a `base.py`: `vector_stores.schemas` imports only `chunking.schemas`, `ingestion.schemas`, `chunks.schemas`, `core.schemas`.

`VectorMatch.chunk.concept` carries the concept attributes; the base converts matches to `RetrievedChunk`.

### `VectorStore` ABC

```python
# rag_sdk/vector_stores/base.py
class VectorStore(ManagedClient):
    family: ClassVar[str] = "vector_store"
    name: ClassVar[VectorStoreName]

    @final
    def upsert(self, request: VectorUpsertRequest) -> None:
        with self._tracing.span(SpanRequest(name=self.span_name("upsert"), metadata={"component": self.name, "collection": request.collection, "chunks": len(request.chunks)})):
            with self._vendor_errors_wrapped("upsert"):
                self._upsert(request)

    @final
    def query(self, request: VectorQueryRequest) -> tuple[RetrievedChunk, ...]:
        with self._tracing.span(SpanRequest(name=self.span_name("query"), metadata={"component": self.name, "collection": request.collection, "top_k": request.top_k})) as observation:
            with self._vendor_errors_wrapped("query"):
                try:
                    matches = self._query(request)
                except CollectionNotFoundError:
                    return ()
            retrieved = ranked_by_relevance(_retrieved_from_match(match) for match in matches)[: request.top_k]
            observation.update(ObservationUpdate(metadata={"retrieved": len(retrieved)}))
            return retrieved

    @final
    def fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        with self._vendor_errors_wrapped("fetch"):
            try:
                return self._fetch(request)
            except CollectionNotFoundError:
                return ()

    @final
    def delete_chunks(self, request: ChunkDeletionRequest) -> None:
        if not request.chunk_ids:
            return
        with self._vendor_errors_wrapped("delete_chunks"), suppress(CollectionNotFoundError):
            self._delete_chunks(request)

    @final
    def delete_collection(self, collection: str) -> None:
        with self._vendor_errors_wrapped("delete_collection"), suppress(CollectionNotFoundError):
            self._delete_collection(collection)

    @final
    def describe_collection(self, collection: str) -> VectorCollection | None:
        with self._vendor_errors_wrapped("describe_collection"):
            try:
                return self._describe_collection(collection)
            except CollectionNotFoundError:
                return None

    @final
    def list_collections(self) -> tuple[str, ...]:
        with self._vendor_errors_wrapped("list_collections"):
            return tuple(sorted(self._list_collections()))

    @contextmanager
    def _vendor_errors_wrapped(self, operation: str) -> Iterator[None]:
        try:
            yield
        except self.vendor_errors as error:
            raise VectorStoreOperationError(store=self.name, operation=operation, cause=str(error)) from error

    @abstractmethod
    def _upsert(self, request: VectorUpsertRequest) -> None: ...
    @abstractmethod
    def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]: ...
    @abstractmethod
    def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]: ...
    @abstractmethod
    def _delete_chunks(self, request: ChunkDeletionRequest) -> None: ...
    @abstractmethod
    def _delete_collection(self, collection: str) -> None: ...
    @abstractmethod
    def _describe_collection(self, collection: str) -> VectorCollection | None: ...
    @abstractmethod
    def _list_collections(self) -> Sequence[str]: ...


def _retrieved_from_match(match: VectorMatch) -> RetrievedChunk:
    return RetrievedChunk(**match.chunk.model_dump(), score=(1.0 + match.cosine_similarity) / 2.0)
```

- `_vendor_errors_wrapped` lives on `ManagedClient` (shared with `GraphStore` and `AppDatabase`), parameterised by the family error type: signature `_vendor_errors_wrapped(self, operation: str, error_type: type[ManagedClientOperationError]) -> ...`. Define `ManagedClientOperationError(RagSdkError)` in `core/errors.py` with `__init__(self, *, client: str, operation: str, cause: str)`; `VectorStoreOperationError(VectorStoreError, ManagedClientOperationError)`, `GraphStoreOperationError(GraphStoreError, ManagedClientOperationError)`. Update the `ManagedClient` snippet from module 02 accordingly.
- `fetch` returns `Chunk` (no score). `get_all` / `get_by_concept_paths` and the "score 0.0" convention are deleted; consumers needing scores build `RetrievedChunk` themselves (BM25, graph).
- `list_collections` returns sorted tuples (Neo4j already sorted `list_knowledge_base_ids`; now uniform).
- `query` result ordering is enforced by the base (`ranked_by_relevance`), so adapters return matches in any order.

### Adapters (each: `vendor_errors`, keyword-only constructor, hooks)

| Adapter | `vendor_errors` | Missing collection → `CollectionNotFoundError` in | Notes |
|---|---|---|---|
| `ChromaVectorStore` | `(chromadb.errors.ChromaError, httpx.HTTPError)` — verify the installed `chromadb` exposes `ChromaError`; else use the base class its `NotFoundError` inherits from | `_query`, `_fetch`, `_delete_chunks`, `_delete_collection`, `_describe_collection` (translate chromadb `NotFoundError`) | Collections created with cosine space: `get_or_create_collection(name=..., configuration={"hnsw": {"space": "cosine"}}, metadata={MANIFEST_METADATA_KEY: manifest_json})`. Verify `configuration` support in chromadb ≥1.0.0; fallback `metadata={"hnsw:space": "cosine", ...}`. `_query` returns `VectorMatch(cosine_similarity=1.0 - distance)` (cosine distance ⇒ similarity). `_ping` = `heartbeat()` truthiness; `_close` no-op. Manifest stored as one JSON string under `MANIFEST_METADATA_KEY = "rag_manifest"` (Chroma metadata values must be scalars). |
| `QdrantVectorStore` | `(qdrant_client.http.exceptions.UnexpectedResponse, qdrant_client.http.exceptions.ResponseHandlingException)` | `_query`, `_fetch` (check `collection_exists` first), deletes | `_query` → `point.score` is cosine similarity. Catalog manifest via `catalog.manifest_json`. |
| `PgvectorVectorStore` | `(sqlalchemy.exc.SQLAlchemyError,)` | `_describe_collection` returns `None` when no row; `_query`/`_fetch`/deletes raise `CollectionNotFoundError` when the collection row is missing (one `SELECT 1` on `rag_vector_collections`, or join in the same query) | `cosine_distance` → similarity `1 - distance`. Manifest in the JSONB column. |
| `PineconeVectorStore` | `(pinecone.exceptions.PineconeException,)` — verify module path in pinecone ≥10 | `_collection_index() is None` → raise `CollectionNotFoundError` | `match.score` cosine. `_server_version` returns `None`. `_fetch` with concept paths filters server-side via metadata filter `{"concept_path": {"$in": [...]}}` instead of client-side `get_all` scan. Delete `_declared_dimensions` (dimensions read from manifest). |
| `WeaviateVectorStore` | `(weaviate.exceptions.WeaviateBaseError,)` | `_existing_collection` raises `CollectionNotFoundError` | similarity `1 - metadata.distance`; a missing distance raises `VectorStoreOperationError` (no silent 1.0). Keep `VectorStoreWriteError` on batch failures. |

- Adapters that connect or create catalogs eagerly in `__init__` (Qdrant, Weaviate, Pinecone, pgvector, Chroma `HttpClient`) wrap their `vendor_errors` there into `VectorStoreOperationError(store=..., operation="connect", cause=...)`, closing any half-open client first (port of the existing close-then-reraise in `qdrant_store.py:61`, `weaviate_store.py:100`). The server factory then only catches `ManagedClientOperationError` (module 13).
- Constructors (keyword-only): `ChromaVectorStore(*, host, port, tracing=None)`, `QdrantVectorStore(*, url, api_key: str | None = None, tracing=None)`, `PgvectorVectorStore(*, database_url, tracing=None)`, `PineconeVectorStore(*, api_key, cloud, region, index_prefix, tracing=None)`, `WeaviateVectorStore(*, url, grpc_port, api_key: str | None = None, tracing=None)`.
- Each adapter keeps its local field-name constants (`TEXT_FIELD`, …) private to the module; the shared record fields come from `records.py`.
- `__all__` removed from `chroma_store.py` (no other adapter has one).
- Remove every `except Exception` in `heartbeat` implementations — `ManagedClient.is_reachable` handles reachability via `vendor_errors`.

### Records

```python
# rag_sdk/vector_stores/records.py
RecordFieldValue = str | int | float | bool

KNOWLEDGE_BASE_ID_FIELD = "knowledge_base_id"
CONCEPT_PATH_FIELD = "concept_path"
ORDINAL_FIELD = "ordinal"
HEADING_PATH_FIELD = "heading_path"
CONTENT_HASH_FIELD = "content_hash"
CONCEPT_FIELD = "concept_json"


class StoredChunkRecord(FrozenModel):
    chunk_id: str
    text: str
    fields: dict[str, RecordFieldValue]


def chunk_to_record(chunk: Chunk) -> StoredChunkRecord:
    fields: dict[str, RecordFieldValue] = {
        KNOWLEDGE_BASE_ID_FIELD: chunk.knowledge_base_id,
        CONCEPT_PATH_FIELD: chunk.concept_path,
        ORDINAL_FIELD: chunk.ordinal,
        CONTENT_HASH_FIELD: chunk.content_hash,
        CONCEPT_FIELD: chunk.concept.model_dump_json(),
    }
    if chunk.heading_path is not None:
        fields[HEADING_PATH_FIELD] = chunk.heading_path
    return StoredChunkRecord(chunk_id=chunk.chunk_id, text=chunk.text, fields=fields)


def chunk_from_record(record: StoredChunkRecord) -> Chunk:
    return Chunk(
        chunk_id=record.chunk_id,
        knowledge_base_id=str(record.fields[KNOWLEDGE_BASE_ID_FIELD]),
        concept_path=str(record.fields[CONCEPT_PATH_FIELD]),
        ordinal=int(record.fields[ORDINAL_FIELD]),
        heading_path=_optional_text(record.fields.get(HEADING_PATH_FIELD)),
        text=record.text,
        content_hash=str(record.fields[CONTENT_HASH_FIELD]),
        concept=ConceptAttributes.model_validate_json(str(record.fields[CONCEPT_FIELD])),
    )
```

This fixes the lossy list flattening (`chunk_records.py:15-19`: `tags`/`source_ids` became comma-joined strings). Records written before this change have no `concept_json`; the manifest check (below) forces a rebuild before such records are read.

### Collection naming

```python
# rag_sdk/vector_stores/naming.py
class CollectionNamer:
    def __init__(self, *, embedding_model_name: str) -> None:
        self._embedding_model_name = embedding_model_name

    def collection_for(self, knowledge_base_id: str, index_id: str = DEFAULT_INDEX_ID) -> str:
        return collection_name_for(knowledge_base_id, self._embedding_model_name, index_id)
```

`collection_name_for`, `collection_name_prefix_for`, `index_collections_prefix_for`, `embedding_model_digest`, `short_digest` move verbatim (keep digest formats so existing collection names stay stable). `CollectionNamer` is a plain value class (not a `Component`).

### `GraphStore` ABC

```python
# rag_sdk/graph_stores/schemas.py
class GraphStoreName(StrEnum):
    NEO4J = "neo4j"


class GraphNode(FrozenModel):
    path: str
    title: str | None = None
    concept_type: str | None = None
    hops: int = Field(ge=0)


class GraphNeighborhood(FrozenModel):
    nodes: tuple[GraphNode, ...]
    links: tuple[ConceptLink, ...]


class GraphConceptUpsertRequest(FrozenModel):
    knowledge_base_id: str
    concepts: tuple[ConceptDoc, ...]


class GraphLinkUpsertRequest(FrozenModel):
    knowledge_base_id: str
    links: tuple[ConceptLink, ...]


class GraphPruneRequest(FrozenModel):
    knowledge_base_id: str
    keep_paths: tuple[str, ...]


class NeighborhoodRequest(FrozenModel):
    knowledge_base_id: str
    seed_paths: tuple[str, ...] = Field(min_length=1)
    max_hops: int = Field(ge=1)
```

`GraphEdge` is replaced by `ConceptLink(source: str, target: str)` from `rag_sdk/knowledge/schemas.py` (module 05) — one link type for loader output, graph writes and neighborhood edges. `GraphNode.type` → `concept_type` (builtin shadow).

```python
class GraphStore(ManagedClient):
    family: ClassVar[str] = "graph_store"
    name: ClassVar[GraphStoreName]

    @final
    def upsert_concepts(self, request: GraphConceptUpsertRequest) -> None: ...      # no-op when concepts empty
    @final
    def upsert_links(self, request: GraphLinkUpsertRequest) -> int: ...           # returns links created; 0 when empty
    @final
    def prune_concepts(self, request: GraphPruneRequest) -> int: ...               # was delete_missing
    @final
    def neighborhood(self, request: NeighborhoodRequest) -> GraphNeighborhood: ...
    @final
    def delete_knowledge_base(self, knowledge_base_id: str) -> None: ...
    @final
    def list_knowledge_base_ids(self) -> tuple[str, ...]: ...                     # sorted by base
```

Every public method traces `graph_store.<operation>` (except `list_knowledge_base_ids`), wraps `vendor_errors` into `GraphStoreOperationError`, and calls the `_`-prefixed hook. `Neo4jGraphStore(*, uri, user, password, database=None, tracing=None)`, `vendor_errors = (neo4j.exceptions.Neo4jError, neo4j.exceptions.DriverError)`; `_ping` = `verify_connectivity()` returning `True`; `_server_version` returns the version number only: `agent = driver.get_server_info().agent` (`"Neo4j/5.26.0"`) → `agent.partition("/")[2] or agent`. `rag_server/infrastructure/connections/versions.py` keeps parsing whatever `server_version()` returns, so both formats remain valid input there. `upsert_concepts` writes `concept.trust_tier` from the typed field (removes the `"trust_tier"` literal at `neo4j_store.py:81`).

### Manifest consumers (replace `infrastructure/stores/metadata.py`)

| Old helper | New expression |
|---|---|
| `stored_chunk_count(info)` | `collection.chunk_count if collection else 0` |
| `stored_ingestion_report(info)` | `collection.manifest.last_report if collection and collection.manifest else None` |
| `stored_embedding_dimensions(info)` | `collection.manifest.embedding_dimensions if ... else None` |
| `ingestion_collection_metadata(report, ...)` | `CollectionManifest(...)` built in `IngestionPipeline` (module 10) |
| `collection_info.metadata.get(LAST_INGESTED_AT_METADATA_KEY)` (bm25_retriever.py:130, agentic_tools.py:198) | `collection.manifest.last_ingested_at` |

Rule: a `VectorCollection` whose `manifest is None` but `chunk_count > 0` was written by the previous format → `IngestionPipeline` treats it as requiring a rebuild (module 10). That single rule also recreates Chroma collections with cosine space.

## Dependencies

- Module 02 (`ManagedClient`, tracing DTOs, ranking helpers), module 05 for `ConceptLink`/`ConceptAttributes`/`Chunk` (implement module 05's `chunks/schemas.py` and `knowledge/schemas.py` first if executing strictly in order — the two modules may be implemented together).

## Integration Notes

- `rag_server/application/infrastructure/factory.py` `InfrastructureClient` union and `cast("VectorStore", ...)` calls (`factory.py:35,198-207`) become `ManagedClient`-typed construction per kind (module 13).
- `api/health.py` collapses to one helper: `def is_client_reachable(client: ManagedClient | None) -> bool | None`.
- `application/infrastructure/connection_testing.py:25-30` `_is_reachable` with three casts is deleted; call `client.is_reachable()`.

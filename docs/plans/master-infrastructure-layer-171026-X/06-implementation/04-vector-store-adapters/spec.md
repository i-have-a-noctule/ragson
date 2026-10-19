# Vector Store Adapters Implementation

## Overview

This module adds four new `VectorStore` implementations: Qdrant, pgvector, Weaviate and Pinecone. Each fully satisfies the existing Protocol in `infrastructure/stores/base.py`. A shared helper module converts between chunks and store records so that every adapter returns identical `RetrievedChunk`s.

## Implicit contract every adapter must honor (from current consumers)

1. **Named collections** follow the `collection_name_for` rules: `[a-z0-9_]`, at most 63 characters.
2. **Collection-level string metadata.**
   - `upsert(collection, [], [], collection_metadata=...)` must create the collection's catalog entry if it is missing and **replace** its metadata. It is used by `pipeline.py::_persist_collection_metadata`.
   - `collection_info(name)` returns `CollectionInfo(name, count, metadata)`, or `None` when the collection is unknown.
3. **`get_all`** returns every chunk with its text and metadata (score `0.0`). BM25 and the ingestion hash diff depend on it.
4. **`get_by_concept_paths`** filters by `concept_path IN (...)`.
5. **`query`** returns results sorted by descending `score`, where a higher score is more similar.
6. **`list_collections`** returns the names; it is used for prefix scans.
7. **`delete_ids` / `delete_collection`** must not raise when the collection or the ids are already gone.
8. **`heartbeat()`** returns `bool` and never raises.
9. **`close()`** is new and releases the client.

## Files to Modify/Create

- `infrastructure/stores/base.py`: add `def close(self) -> None: ...` to `VectorStore`. Also add `def close(self) -> None: ...` to `GraphStore`; `Neo4jGraphStore.close` already exists.
- `infrastructure/stores/chunk_records.py` (new): move `flatten_metadata`, `RESERVED_METADATA_KEYS` and `chunk_to_stored_metadata` from `chroma_store.py`. Add `retrieved_chunk_from_record(chunk_id: str, text: str, metadata: Mapping[str, object], score: float) -> RetrievedChunk`, which is the body of `ChromaVectorStore._to_retrieved_chunk`.
- `infrastructure/stores/chroma_store.py`: import the helpers from `chunk_records`, keep `__all__`, and add `close()` as a no-op (the HttpClient has nothing to close).
- `infrastructure/stores/qdrant_store.py` (new): `QdrantVectorStore`.
- `infrastructure/stores/pgvector_store.py` (new): `PgvectorVectorStore`.
- `infrastructure/stores/weaviate_store.py` (new): `WeaviateVectorStore`.
- `infrastructure/stores/pinecone_store.py` (new): `PineconeVectorStore`.
- `infrastructure/stores/catalog.py` (new): shared catalog constants `CATALOG_NAME = "rag_collection_catalog"`, `CATALOG_METADATA_FIELD = "metadata_json"` and `CATALOG_DIMENSIONS_FIELD = "dimensions"`, plus `stable_point_id(name: str) -> str` (`str(uuid5(NAMESPACE_URL, name))`).

Every adapter does its client-library import at the top of its own module. That module is imported lazily by the factory (module 02), so unused backends cost nothing at startup.

## Implementation Guidelines (orientative)

### Qdrant: `QdrantVectorStore(url: str, api_key: str | None)`

- Client: `QdrantClient(url=url, api_key=api_key, timeout=CLIENT_TIMEOUT_SECONDS)`.
- **Catalog**: collection `rag_collection_catalog` with `VectorParams(size=1, distance=Distance.DOT)`, created in `__init__` if missing. Points have id `stable_point_id(name)`, vector `[1.0]` and payload `{name, metadata_json, dimensions}`.
- **upsert**:
  1. If `collection_metadata` is set, write the catalog point, keeping the stored `dimensions`.
  2. If there are no chunks, return.
  3. Create the collection lazily with `VectorParams(size=len(vectors[0]), distance=Distance.COSINE)`, plus a payload index on `concept_path` (keyword).
  4. Upsert `PointStruct(id=stable_point_id(chunk.chunk_id), vector=vector, payload={"chunk_id", "text", **chunk_to_stored_metadata(chunk)})` in batches.
  5. Write `dimensions` to the catalog.
- **query**: `client.query_points(collection, query=vector, limit=top_k, with_payload=True).points`. Map each point to `retrieved_chunk_from_record(payload["chunk_id"], payload["text"], payload, point.score)`.
- **get_all**: loop `client.scroll(collection, limit=SCROLL_PAGE_SIZE, with_payload=True, with_vectors=False, offset=next_offset)` until `next_offset is None`.
- **get_by_concept_paths**: scroll with `Filter(must=[FieldCondition(key="concept_path", match=MatchAny(any=concept_paths))])`.
- **delete_ids**: `client.delete(collection, points_selector=PointIdsList(points=[stable_point_id(id) ...]))`. Skip it if the collection does not exist.
- **delete_collection**: delete the collection if it exists, and delete its catalog point.
- **collection_info**: read the catalog point (or return `None`). The count is `client.count(collection, exact=True).count` when the collection exists, otherwise 0.
- **list_collections**: scroll the catalog and collect the `name` payloads.
- **heartbeat**: `client.get_collections()` inside a try block.
- **close**: `client.close()`.

### pgvector: `PgvectorVectorStore(database_url: str)`

- Engine: `create_engine(psycopg_url(database_url), pool_pre_ping=True)`, reusing `psycopg_url` from module 03.
- `__init__` runs `CREATE EXTENSION IF NOT EXISTS vector`, then `METADATA.create_all(engine)` for two tables in the store module:

```python
VECTOR_COLLECTIONS = Table(
    "rag_vector_collections",
    METADATA,
    Column("name", Text, primary_key=True),
    Column("metadata", JSONB, nullable=False, server_default="{}"),
    Column("dimensions", Integer),
)
VECTOR_CHUNKS = Table(
    "rag_vector_chunks",
    METADATA,
    Column("collection", Text, primary_key=True),
    Column("chunk_id", Text, primary_key=True),
    Column("text", Text, nullable=False),
    Column("concept_path", Text, nullable=False, index=True),
    Column("metadata", JSONB, nullable=False),
    Column("embedding", Vector(), nullable=False),
)  # pgvector.sqlalchemy.Vector, no fixed dim
```

- **upsert**: upsert the collection row, then the chunk rows, using `postgresql_insert(...).on_conflict_do_update` inside one `engine.begin()`.
- **query**: `select(..., VECTOR_CHUNKS.c.embedding.cosine_distance(vector).label("distance")).where(collection == name).order_by("distance").limit(top_k)`, with `score = 1.0 - distance`.
- No ANN index. This is a known simplification; see `05-risks.md`.
- **get_by_concept_paths**: `.where(concept_path.in_(paths))`.
- **delete_collection**: delete the chunk rows and the collection row.
- **collection_info**: the collection row plus `count(*)`, or `None`.
- **heartbeat**: `SELECT 1`.
- **close**: `engine.dispose()`.

### Weaviate: `WeaviateVectorStore(url: str, grpc_port: int, api_key: str | None)`

- Client: `weaviate.connect_to_custom(http_host, http_port, http_secure, grpc_host, grpc_port, grpc_secure, auth_credentials=Auth.api_key(api_key) if api_key else None)`, with host, port and secure parsed from `url`.
- **Name mapping**: `_weaviate_name(name) = "Rag_" + name`. `list_collections` reads names from the catalog, so the mapping never has to be inverted.
- **Catalog**: collection `Rag_collection_catalog`, `vector_config=Configure.Vectors.self_provided()` (or `vectorizer_config=Configure.Vectorizer.none()`, depending on the client version), with properties `name`, `metadata_json` and `dimensions`. Objects use uuid `generate_uuid5(name)` and have no vector.
- **Chunk collection**: create lazily with self-provided vectors and cosine distance. Properties: `chunk_id`, `text`, `concept_path`, `knowledge_base_id`, `heading_path`, `title` and `metadata_json`. The full metadata is stored as a JSON string, because Weaviate properties are typed. Use `generate_uuid5(chunk_id)`.
- **upsert**: `collection.batch.fixed_size(...)` with `add_object(properties, vector, uuid)`. Check `collection.batch.failed_objects` afterwards and raise if it is non-empty.
- **query**: `collection.query.near_vector(near_vector=vector, limit=top_k, return_metadata=MetadataQuery(distance=True))`, with `score = 1.0 - distance`.
- **get_all**: `for item in collection.iterator(): ...`.
- **get_by_concept_paths**: `collection.query.fetch_objects(filters=Filter.by_property("concept_path").contains_any(paths), limit=...)`. Page it, because `fetch_objects` has a limit.
- **delete_ids**: `collection.data.delete_many(where=Filter.by_property("chunk_id").contains_any(ids))`.
- **heartbeat**: `client.is_ready()`.
- **close**: `client.close()`.

### Pinecone: `PineconeVectorStore(api_key, cloud, region, index_prefix)`

- Client: `Pinecone(api_key=api_key)`.
- **Indexes**:
  - `{prefix}-catalog`, dimension 1, metric `dotproduct`, created in `__init__` if missing with `ServerlessSpec(cloud, region)`;
  - one `{prefix}-{dimensions}` index (metric `cosine`) per embedding dimension, created on demand.
  - Wait for each index to be ready, polling `describe_index(...).status["ready"]`.
- **Namespace**: the collection name, inside the dimension index.
- **Catalog records**: id = collection name, values `[1.0]`, metadata `{metadata_json, dimensions}`. `collection_info` reads the record (or returns `None`). The count comes from `describe_index_stats().namespaces[name].vector_count`, or 0.
- **upsert**: vectors are `{"id": chunk_id, "values": vector, "metadata": {"text": chunk.text, **chunk_to_stored_metadata(chunk)}}`, sent in batches of `UPSERT_BATCH_SIZE = 100`.
  - Pinecone metadata values must be str, number, bool or list[str]. `flatten_metadata` already produces those types.
- **query**: `index.query(namespace=name, vector=vector, top_k=top_k, include_metadata=True)`; `match.score` is already a cosine similarity.
- **get_all**: for each `ids_page` in `index.list(namespace=name)`, call `index.fetch(ids=ids_page, namespace=name)` and convert the records.
- **get_by_concept_paths**: Pinecone requires a vector for a filtered query, and `list` cannot filter by metadata. So run `get_all` and filter in Python. Document this in the code as a deliberate simplification; graph seeds are small.
- **delete_ids**: `index.delete(ids=..., namespace=name)`.
- **delete_collection**: `index.delete(delete_all=True, namespace=name)`, then delete the catalog record. Ignore not-found errors.
- **list_collections**: concatenate the pages of `catalog_index.list()`.
- **heartbeat**: `client.list_indexes()` inside a try block.
- **close**: no-op.

### Shared behavior

- Batch every upsert with a module constant: `UPSERT_BATCH_SIZE`, `SCROLL_PAGE_SIZE`.
- Never log chunk text or secrets.
- Don't wrap client exceptions inside query paths. Today they surface the same way Chroma's do (500, or a FAILED run).

## Dependencies

- `qdrant-client>=1.12`, `pgvector>=0.3.6`, `weaviate-client>=4.9` and `pinecone>=5.4`, plus `sqlalchemy` and `psycopg` from module 03.
- `infrastructure/database/sql/app_database.py::psycopg_url` (module 03).
- Check each library's current method names in its docs before coding. The snippets above follow the v4 Weaviate, v5+ Pinecone and 1.12+ Qdrant APIs.

## Integration Notes

- Module 02's factory builds the adapters with exactly these constructor kwargs:
  - `QdrantVectorStore(url, api_key)`;
  - `PgvectorVectorStore(database_url)`;
  - `WeaviateVectorStore(url, grpc_port=int(value("grpc_port") or 50051), api_key)`;
  - `PineconeVectorStore(api_key, cloud=value("cloud") or "aws", region=value("region") or "us-east-1", index_prefix=value("index_prefix") or "rag")`.
- `infrastructure/stores/metadata.py`, `domain/retrieval/*`, `application/indexes/*` and `application/ingestion/pipeline.py` stay unchanged for vector operations.

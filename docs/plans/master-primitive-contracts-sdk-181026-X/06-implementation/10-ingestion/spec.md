# Ingestion Pipeline Implementation

## Overview

Move `IngestionPipeline` into `rag_sdk/ingestion/pipeline.py`, remove its dependencies on `Settings` and on the server's `ensure_knowledge_base_exists`, give it a single public `ingest(IngestionRequest) -> IngestionReport`, and replace the stringly collection metadata with `CollectionManifest`. A collection without a manifest (written by the previous format) is rebuilt automatically.

## Files to Modify/Create

- `rag_sdk/ingestion/schemas.py` (new) — `IngestionConfig`, `IngestionRequest`, `IngestionReport` (moved from `chunking/schemas.py`).
- `rag_sdk/ingestion/errors.py` (new) — `IngestionError(RagSdkError)` root; `EmbeddingModelMismatchError(IngestionError)` with `__init__(*, collection, stored_model, current_model)`; `EmbeddingDimensionsChangedError(IngestionError)` with `__init__(*, collection, stored_dimensions, embedded_dimensions)` (two failures that shared one error class with prose messages).
- `rag_sdk/ingestion/pipeline.py` (moved from `rag_server/application/ingestion/pipeline.py`).
- `rag_server/application/ingestion/errors.py` — delete the moved errors; keep server-only errors if any remain (else delete the file).
- `rag_server/application/ingestion/service.py` — `preview_chunking` keeps its server role; switch to SDK `build_chunker` + `ChunkingRequest`.
- `rag_server/application/knowledge_bases/service.py`, `bootstrap.py`, `application/indexes/service.py`, `application/infrastructure/switching.py`, `api/knowledge_bases/{router,dependencies}.py`, `composition.py:299-318` — call sites.
- `tests/test_ingestion_pipeline.py`, `tests/test_bootstrap.py` (`FailingPipeline(IngestionPipeline)` in `test_api_e2e.py:124`) — constructor/`ingest` call shape.

## Implementation Guidelines

### Schemas

```python
# rag_sdk/ingestion/schemas.py
class IngestionConfig(FrozenModel):
    knowledge_bases_directory: Path
    default_chunking: ChunkingConfig
    embedding_provider_type: str


class IngestionRequest(FrozenModel):
    knowledge_base_id: str = Field(min_length=1)
    index_id: str = DEFAULT_INDEX_ID
    chunking: ChunkingConfig | None = None
    rebuild: bool = False


class IngestionReport(FrozenModel):
    knowledge_base_id: str
    index_id: str
    concepts: int
    chunks_total: int
    chunks_upserted: int
    chunks_unchanged: int
    chunks_deleted: int
    average_chunk_characters: float
    concepts_deleted_from_graph: int
    edges_created: int
    edges_skipped_broken: int
    embedding_model: str
    chunker: ChunkerName
    chunking: ChunkingConfig
    ingested_at: datetime
    duration_ms: float
    rebuilt: bool
    usage: ModelUsage = ModelUsage()
```

New fields: `rebuilt` (true when the caller asked for it or the pipeline forced it because the manifest was missing) and `usage` (embedding + semantic-chunker tokens; previously invisible). `chunker`/`ingested_at` are typed.

### Pipeline

```python
class IngestionPipeline:
    def __init__(
        self,
        *,
        loader: KnowledgeBaseLoader,
        embedding_model: EmbeddingModel,
        vector_store: VectorStore,
        graph_store: GraphStore | None,
        config: IngestionConfig,
        tracing: TracingRuntime | None = None,
    ) -> None: ...

    @property
    def embedding_model_name(self) -> str: ...

    def ingest(self, request: IngestionRequest) -> IngestionReport: ...
```

- `IngestionPipeline` is a concrete orchestrator, not a family (one implementation; consumers depend on its DTOs). It holds `self._collection_namer = CollectionNamer(embedding_model_name=embedding_model.model_name)`.
- `ingest` opens the root observation `ingest.<knowledge_base_id>` (unchanged name, `RootObservationRequest`), then `_ingest`.
- `_ingest` steps (port of `pipeline.py:98-189`):
  1. `existing = vector_store.describe_collection(collection)`.
  2. `requires_rebuild = request.rebuild or (existing is not None and existing.manifest is None and existing.chunk_count > 0)` — named boolean; legacy collections are rebuilt.
  3. `resolved_chunking = request.chunking or (existing.manifest.chunking if existing and existing.manifest else None) or config.default_chunking` (deletes `_stored_chunking` and its `ValidationError` swallow; the manifest is validated by the store's `describe_collection`).
  4. `bundle = loader.load(KnowledgeBaseSource(knowledge_base_id=..., root=config.knowledge_bases_directory / knowledge_base_id))` — `KnowledgeBaseLoader.load` raises `UnknownKnowledgeBaseError` (replaces `ensure_knowledge_base_exists`, which stays in the server only for non-ingestion callers).
  5. Rebuild → `_delete_existing` (graph store wipe only for `DEFAULT_INDEX_ID`, then `vector_store.delete_collection` — no `collection_info` guard: the store base no-ops on missing collections). Otherwise `_guard_embedding_model_change(existing)` raising `EmbeddingModelMismatchError`.
  6. `chunker = build_chunker(resolved_chunking, embedding_model=..., tracing=...)`; `_chunk_diff` uses `chunker.chunk(ChunkingRequest(...)).chunks` and stored hashes from `vector_store.fetch(ChunkFetchRequest(collection=collection))` → `{chunk.chunk_id: chunk.content_hash}` (typed field; was `metadata.get("content_hash")`). After a rebuild, stored hashes are empty.
  7. `_embed_and_upsert`: `embedding_model.embed(EmbeddingRequest(texts=..., input_type="document"))`; dimension guard raises `EmbeddingDimensionsChangedError`; `vector_store.upsert(VectorUpsertRequest(collection=..., chunks=..., vectors=result.vectors))`.
  8. `vector_store.delete_chunks(ChunkDeletionRequest(collection=..., chunk_ids=tuple(stale)))` (the base no-ops on empty).
  9. Graph sync via `GraphConceptUpsertRequest`, `GraphLinkUpsertRequest` (resolvable `bundle.links` only), `GraphPruneRequest`.
  10. Build `IngestionReport`, then persist the manifest: `vector_store.upsert(VectorUpsertRequest(collection=..., chunks=(), vectors=(), manifest=CollectionManifest(embedding_model=..., embedding_provider_type=config.embedding_provider_type, embedding_dimensions=embedded_dimensions or stored_dimensions, index_id=..., chunking=resolved_chunking, last_ingested_at=report.ingested_at, last_report=report)))`. When neither embedded nor stored dimensions exist (empty knowledge base) the manifest is skipped and a structured `ingestion_manifest_skipped` warning is logged; `CollectionManifest.embedding_dimensions` requires `> 0`.
- The inner `ingest.*` spans (`ingest.load_bundle`, `ingest.rebuild_cleanup`, `ingest.chunk`, `ingest.embed`, `ingest.upsert`, `ingest.delete_stale`, `ingest.sync_graph`) are deleted: each component now traces itself (`knowledge.load`, `chunking.chunk`, `embedding.embed`, `vector_store.upsert`, `graph_store.*`). Keep only `ingest.chunk_diff` as a pipeline-owned span around the diff computation.
- Logging events `ingestion_started` / `ingestion_completed` stay (add `rebuilt=`).
- `collection_version_tag()` → `datetime.now(UTC)` stored as `datetime`.

### Server call sites

```python
# rag_server/composition.py
def get_ingestion_pipeline(embedding_key: ResolvedRoleKey, infrastructure_key: ResolvedInfrastructureKey) -> IngestionPipeline:
    settings = get_settings()
    embedding_connection = get_provider_connection_service().get_connection(embedding_key.connection_id)
    return IngestionPipeline(
        loader=get_knowledge_base_loader(),
        embedding_model=get_provider_factory().embedding_model(embedding_key),
        vector_store=...,
        graph_store=...,
        config=IngestionConfig(
            knowledge_bases_directory=settings.knowledge_bases_directory,
            default_chunking=default_chunking_config(chunker=settings.default_chunker, chunk_size=settings.chunk_size_chars, chunk_overlap=settings.chunk_overlap_chars),
            embedding_provider_type=embedding_connection.provider_type.value,
        ),
        tracing=get_tracing(),
    )
```

Every `pipeline.ingest(knowledge_base_id, chunking=..., index_id=..., rebuild=...)` → `pipeline.ingest(IngestionRequest(...))`. Error mappings in `rag_server/api/knowledge_bases/router.py` for `EmbeddingModelMismatchError` add `EmbeddingDimensionsChangedError` with the same HTTP status.

`application/indexes/service.py:80-113` and `application/knowledge_bases/service.py:63,101,127` read `VectorCollection.chunk_count` and `manifest.last_report` / `manifest.last_ingested_at` / `manifest.chunking` instead of metadata keys; `IndexInfo.last_ingested_at`, `KnowledgeBaseInfo.last_ingested_at` become `datetime | None` (wire change, module 14).

## Dependencies

- Modules 03, 04, 05.

## Integration Notes

- First boot after deployment: every existing collection lacks a manifest → bootstrap/ingest rebuilds it once (cost: full re-embedding of every knowledge base and custom index). Document this in the module 15 `CLAUDE.md` "Data migrations" section and in `05-risks.md`.
- `pyright` strict on `rag_sdk` must report zero errors at the end of this module, and the `sdk-independent`, `ports-before-integrations`, `vendor-sdks-confined` import-linter contracts must pass.

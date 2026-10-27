# Ingestion fingerprint

| | |
|---|---|
| **What changes** | An ingest with unchanged files, config and model returns early. It skips the chunking, the full collection read, the embedding and the manifest write. |
| **Who notices** | Nobody directly. The bootstrap and `POST /knowledge-bases/{id}/ingest` get faster. |
| **Size** | 1 new · 4 edited · M |
| **Depends on** | Nothing |

## Files

| File | Change | What happens |
|---|---|---|
| `packages/rag-sdk/src/rag_sdk/chunking/schemas.py` | `EDIT` | Add `CHUNKING_ALGORITHM_VERSION`. |
| `packages/rag-sdk/src/rag_sdk/vector_stores/schemas.py` | `EDIT` | Add `source_fingerprint` and `source_fingerprint_expires_at` to `CollectionManifest`. |
| `packages/rag-sdk/src/rag_sdk/ingestion/schemas.py` | `EDIT` | Add `SourceFingerprint`. Add `skipped_unchanged` to `IngestionReport`. |
| `packages/rag-sdk/src/rag_sdk/ingestion/fingerprint.py` | `NEW` | `source_fingerprint(...)`, a pure function. |
| `packages/rag-sdk/src/rag_sdk/ingestion/pipeline.py` | `EDIT` | Early return in `_ingest`. Pass the fingerprint to `_persist_manifest`. |

## Steps

- [ ] **1. Add the chunking algorithm version.** Add `CHUNKING_ALGORITHM_VERSION = 1` next to the `DEFAULT_*` constants.
    - *Done when* the constant exists with a comment that says when to bump it.
- [ ] **2. Add the fingerprint fields to the manifest and the report.** Give every new field a default.
    - *Done when* an old manifest JSON without the new fields parses through `manifest_from_json`.
- [ ] **3. Add the fingerprint function.** Hash the sorted concept hashes and the config inputs. Compute the expiry from `stale_after`.
    - *Done when* the same bundle and config give the same value, and a changed file, chunking field or model gives a different value.
- [ ] **4. Return early when the fingerprint matches.** Check after the load and the embedding model guard, before `build_chunker`.
    - *Done when* a second ingest of an unchanged knowledge base returns `skipped_unchanged=True` and makes no `fetch` call.
- [ ] **5. Store the fingerprint with the manifest.** `_persist_manifest` writes both new fields.
    - *Done when* a full ingest writes a manifest with `source_fingerprint` set.

> [!WARNING]
> Never return early when `request.rebuild` is true, when `requires_rebuild` is true, or when the record format is outdated. Index builds and model changes depend on the full path.

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/chunking/schemas.py`

```diff
// packages/rag-sdk/src/rag_sdk/chunking/schemas.py
+# Part of the ingestion source fingerprint: bump it when any chunker, or text_splitting.py,
+# changes its output, so unchanged knowledge bases are chunked again.
+CHUNKING_ALGORITHM_VERSION = 1
```

### `packages/rag-sdk/src/rag_sdk/vector_stores/schemas.py`

```diff
// packages/rag-sdk/src/rag_sdk/vector_stores/schemas.py
 class CollectionManifest(FrozenModel):
     ...
     record_format_version: int = LEGACY_RECORD_FORMAT_VERSION
+    source_fingerprint: str | None = None
+    source_fingerprint_expires_at: datetime | None = None
```

> [!DECISION]
> Every store saves the manifest as one JSON string (`model_dump_json` and `manifest_from_json`). The new fields need no per-store code.

> [!WARNING]
> Do not deploy old SDK code against new manifests. `extra="forbid"` makes old code read a new manifest as `None`, which forces a rebuild.

### `packages/rag-sdk/src/rag_sdk/ingestion/schemas.py`

```diff
// packages/rag-sdk/src/rag_sdk/ingestion/schemas.py
+class SourceFingerprint(FrozenModel):
+    value: str
+    expires_at: datetime | None
+
+
 class IngestionReport(FrozenModel):
     ...
     rebuilt: bool = False
+    skipped_unchanged: bool = False
     usage: ModelUsage = ModelUsage()
```

### `packages/rag-sdk/src/rag_sdk/ingestion/fingerprint.py` (new)

```python
def source_fingerprint(
    bundle: KnowledgeBundle,
    *,
    chunking: ChunkingConfig,
    embedding_model: str,
    embedding_provider_type: str,
    now: datetime,
) -> SourceFingerprint:
    inputs = {
        "concepts": sorted((concept.path, concept.content_hash) for concept in bundle.concepts),
        "chunking": chunking.model_dump(mode="json"),
        "embedding_model": embedding_model,
        "embedding_provider_type": embedding_provider_type,
        "record_format_version": CURRENT_RECORD_FORMAT_VERSION,
        "chunking_algorithm_version": CHUNKING_ALGORITHM_VERSION,
    }
    value = sha256(json.dumps(inputs, sort_keys=True).encode()).hexdigest()
    upcoming_stale_dates = [
        concept.stale_after
        for concept in bundle.concepts
        if concept.stale_after is not None and concept.stale_after > now
    ]
    return SourceFingerprint(value=value, expires_at=min(upcoming_stale_dates, default=None))
```

> [!DECISION]
> `ConceptDoc.content_hash` is the SHA-256 of the full file, frontmatter included. A tag or `stale_after` edit therefore changes the fingerprint. The expiry refreshes the time-based `is_stale` field.

### `packages/rag-sdk/src/rag_sdk/ingestion/pipeline.py`

```diff
// packages/rag-sdk/src/rag_sdk/ingestion/pipeline.py
         if requires_rebuild:
             self._delete_existing(collection, request.knowledge_base_id, request.index_id)
         else:
             self._guard_embedding_model_change(collection, existing)
+        fingerprint = source_fingerprint(
+            bundle,
+            chunking=resolved_chunking,
+            embedding_model=self.embedding_model_name,
+            embedding_provider_type=self._config.embedding_provider_type,
+            now=ingestion_started,
+        )
+        if not requires_rebuild and _is_unchanged(existing, fingerprint, now=ingestion_started):
+            return self._unchanged_report(request, bundle, existing, ingestion_started, progress)
         stored_dimensions = None if requires_rebuild else _stored_dimensions(existing)
 ...
-        self._persist_manifest(collection, report, embedded.dimensions or stored_dimensions)
+        self._persist_manifest(
+            collection, report, embedded.dimensions or stored_dimensions, fingerprint
+        )
```

```python
def _is_unchanged(
    existing: VectorCollection | None, fingerprint: SourceFingerprint, *, now: datetime
) -> bool:
    manifest = existing.manifest if existing is not None else None
    return (
        manifest is not None
        and manifest.last_report is not None
        and manifest.has_current_record_format
        and manifest.source_fingerprint == fingerprint.value
        and (manifest.source_fingerprint_expires_at is None
             or manifest.source_fingerprint_expires_at > now)
    )
```

`_unchanged_report` does these things, in this order:

1. Emit `chunking` with `done=total=len(bundle.concepts)`, then `embedding` with `0/0`.
2. Run the graph check from [Graph hash check](../03-graph-hash-check/spec.md). Until that module lands, emit `linking` with `0/0` and use an empty `GraphSyncReport`.
3. Copy `manifest.last_report` with `model_copy`. Set `chunks_unchanged` to its `chunks_total`, and set `chunks_upserted`, `chunks_deleted` and `usage` to zero values.
4. Set `concepts` to `len(bundle.concepts)`, the graph counts from step 2, a fresh `ingested_at` and `duration_ms`, `rebuilt=False` and `skipped_unchanged=True`.
5. Log `ingestion_skipped_unchanged` with the knowledge base id, the index id and `duration_ms`. Do not write the manifest.

> [!DECISION]
> `request.rebuild` is already part of `requires_rebuild`. The `_is_unchanged` check runs only on the incremental path.

> [!WARNING]
> Keep the counts from `last_report`. `POST /ingest` callers and existing tests read `chunks_unchanged` on a second ingest.

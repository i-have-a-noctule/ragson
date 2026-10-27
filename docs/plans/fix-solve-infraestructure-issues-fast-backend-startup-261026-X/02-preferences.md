# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Solo crítico
- **Detail Level**: Neutral

## 💬 Q&A and Rationale

### 🏷️ Scope

**Q:** Are option 1 (background bootstrap) and option 2 (skip unchanged work) compatible?
**A:** Yes. Apply both.
**Decision:** Option 1 changes when the sync runs. Option 2 changes how much work an unchanged sync does. Together, the API answers in seconds and the background sync is cheap.
**Rejected:** Option 3 (sync outside the reload loop). Dev and production startup would differ.

### 🏷️ Fingerprint

**Q:** Ingest stores `is_stale`, which comes from the current time. How does the fingerprint handle it?
**A:** The fingerprint expires.
**Decision:** Store the earliest future `stale_after` of the bundle with the fingerprint. After that moment, the next sync does the full work and refreshes `is_stale`.
**Rejected:** Stop storing `is_stale`. It changes the record format and the rerank prompt input.

**Q:** Which inputs go into the fingerprint? (Agent decision)
**A:** Sorted `(path, content_hash)` of every concept file, the resolved chunking config, the embedding model name, the embedding provider type, `CURRENT_RECORD_FORMAT_VERSION` and `CHUNKING_ALGORITHM_VERSION`.
**Decision:** `content_hash` is the SHA-256 of the full file, so frontmatter changes are included. The knowledge base and index ids are already in the collection name.
**Rejected:** A per-chunker `version` class attribute. A global constant is simpler and the chunkers share `text_splitting.py`.

**Q:** Does an early return rewrite the manifest? (Agent decision)
**A:** No.
**Decision:** The stored `last_report` keeps the counts of the last real change. The returned report copies those counts and sets `skipped_unchanged=True`.
**Rejected:** Rewrite the manifest with the new report. It costs two Chroma calls and makes `last_ingested_at` mean "last check".

### 🏷️ Graph

**Q:** When does the graph sync run if the fingerprint matches?
**A:** Compare graph hashes.
**Decision:** Add `GraphStore.concept_hashes()`. Sync the graph only when the stored `(path, content_hash)` pairs differ from the files. This catches a graph-only store switch and bootstrap pruning.
**Rejected:** Always sync the graph. It keeps a large part of the current cost.

**Q:** Where does the Neo4j index go? (Agent decision)
**A:** Inside `Neo4jGraphStore`, created once before the first query.
**Decision:** `GraphStore` stays vendor-neutral. The constructor does no network I/O.
**Rejected:** A new schema hook on `ManagedClient`. Only one store needs it.

### 🏷️ Background bootstrap

**Q:** During the background sync, a new or rebuilding knowledge base returns 409 "not ingested". Is this acceptable?
**A:** Yes, with a visible status.
**Decision:** Unchanged knowledge bases answer queries at once. `/health` reports `syncing` until the bootstrap ends.
**Rejected:** Block startup only for rebuilds. It adds a second startup path.

**Q:** How does the bootstrap stop on shutdown or reload? (Agent decision)
**A:** A stop event checked in the progress listener.
**Decision:** The listener raises `KnowledgeBaseBootstrapStoppedError` between batches. The lifespan waits for the task with a timeout, then cancels it, and only then closes the store clients.
**Rejected:** Cancel the task only. The ingest thread keeps writing after the locks release.

**Q:** When is the state `failed`? (Agent decision)
**A:** When the bootstrap raises, or when any knowledge base ends as `failed`.
**Decision:** `skipped` means `bootstrap_on_startup=false` or no embedding provider.
**Rejected:** Report `ready` with failures. The rail then hides a real problem.

### 🏷️ Status surface

**Q:** Where does the sync state appear?
**A:** Health, rail and console.
**Decision:** `HealthStatus.knowledge_bases` is `syncing`, `ready`, `failed` or `skipped`. `status` keeps its meaning (store reachability). The rail polls `/health` while the state is `syncing`.
**Rejected:** Health and console only. The UI user then sees 409 errors with no reason.

### 🏷️ Imports

**Q:** Where are the vendor imports deferred? (Agent decision)
**A:** In `rag_server`, at the call sites of the integration classes.
**Decision:** This is the existing pattern (`composition.py` defers langfuse, `infrastructure/factory.py` defers every store client). The SDK modules keep their typed top-level imports.
**Rejected:** Defer inside `rag_sdk`. Strict pyright then needs `TYPE_CHECKING`, which the repository does not use.

# Fast backend startup

> "Four minutes to tell you that nothing changed. The server has mastered the art of the status meeting."
> - El Barto

## Overview

**Request**: Apply option 1 (background bootstrap) and option 2 (skip the reindex when nothing changed, with hashes) from the startup-time analysis.

**Created**: 26 Oct 2026

## What

- The server imports `sentence_transformers`, `torch` and `lettucedetect` only when a local model loads.
- The ingestion pipeline stores a source fingerprint in the collection manifest. A sync with a matching fingerprint returns early.
- The graph sync runs only when the concept hashes in Neo4j differ from the files.
- Neo4j gets an index on `:Concept(knowledge_base_id, path)`.
- The knowledge base bootstrap runs as a background task. The API accepts requests before the bootstrap ends.
- `GET /health` reports the sync state. The section rail and `make dev` show it.

## Why

The backend needed about 4m20s before it accepted a request. The import took about 23s. About 8s of that was `sentence_transformers` and `torch`. The bootstrap took about 3m10s, but every knowledge base was unchanged. Each `--reload` repeats the full cost, so each saved file blocks the API for minutes.

## Impact

| Area | Effect |
|---|---|
| `rag_sdk` ingestion | New manifest fields and an early-return path. The public `ingest` signature does not change. |
| `rag_sdk` graph stores | New `concept_hashes` operation. The Neo4j store creates one index. |
| `rag_server` lifespan | The bootstrap moves to a background task with a stop signal. |
| `GET /health` | New `knowledge_bases` field. This changes the wire contract. |
| Web UI | The section rail shows "Syncing knowledge bases" while the sync runs. |
| `make dev` | The console prints the sync state after the API answers. |

## Flow

```mermaid
sequenceDiagram
    participant U as uvicorn worker
    participant L as lifespan
    participant B as bootstrap task
    participant P as IngestionPipeline
    U->>L: start (no torch import)
    L->>B: create task, state = syncing
    L-->>U: Application startup complete
    Note over U: API answers requests
    loop each knowledge base
        B->>P: ingest(rebuild=False)
        P->>P: load files, compute fingerprint
        alt fingerprint matches manifest
            P->>P: compare graph hashes, sync graph only if they differ
            P-->>B: report (skipped_unchanged)
        else fingerprint differs
            P->>P: full chunk diff, embed, graph sync
            P-->>B: report, manifest with new fingerprint
        end
    end
    B->>L: state = ready or failed
```

## Watch out

> [!WARNING]
> Keep `make check` green after module 4. Two e2e tests expect the bootstrap to finish before the first request, and three tests compare the full `/health` body.

> [!WARNING]
> Bump `CHUNKING_ALGORITHM_VERSION` when a chunker changes its output. Otherwise the fingerprint matches and the index keeps the old chunks.

> [!NOTE]
> An existing gap stays: `UPSERT_LINKS_QUERY` only merges edges. A link removed from a concept body keeps its `LINKS` edge. This plan does not fix it.

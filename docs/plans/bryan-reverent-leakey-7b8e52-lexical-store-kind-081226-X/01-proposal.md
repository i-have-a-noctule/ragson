# Lexical store infrastructure kind (SQLite FTS5)

> "We had a perfectly good BM25 index that died every time the server blinked. Now it dies on disk, with a WAL file, like a professional."
> - El Barto

## Overview

**Request**: Implement Approach 2. Lexical search becomes its own infrastructure kind, like the graph store. You select it on the Storage screen, and ingestion writes to it.

**Created**: 2026-12-08

## What

- Add a new SDK family `rag_sdk/lexical_stores/` with a `LexicalStore(ManagedClient)` port.
- Add one backend: `integrations/sqlite_fts5/`. It uses the standard `sqlite3` module and the FTS5 extension.
- Add `InfrastructureKind.LEXICAL_STORE`, with a built-in connection `builtin:sqlite_fts5` at `./data/lexical.sqlite3`.
- Ingestion writes every chunk to the lexical store in the same steps as the vector store.
- `BM25Retriever` calls `lexical_store.search()`. The in-memory engine (`rank_bm25`, `LexicalIndexCache`, `LexicalScorer`) goes away.
- Contenders tune three FTS5 column weights (text, heading, title) in place of k1, b and the scorer.
- Experiments record the stores that ran them in a new `stores_used` field.

## Why

- The in-memory BM25 index lives in one process. A restart or a second worker builds it again from a full fetch.
- The first query after an ingest reads the whole collection from the vector store. Large knowledge bases make this slow.
- An infrastructure kind makes lexical search a layer that you plug in. It gets a connection, a health check and a Storage section.

## Impact

- **SDK**: one new family, one new integration, one fake. The `lexical/` family keeps only the tokenizer, stopwords and `TextLanguage` (evaluation and topic clustering use them).
- **Server**: one new kind across the catalog, factory, resolution, composition, health, switching and the delete paths of knowledge bases and indexes.
- **Wire contracts**: `InfrastructureKind`, `InfrastructureType`, `HealthStatus`, `LatencyComponent` (`lexical_search`), the hybrid strategy parameters, and `Experiment.stores_used`.
- **Frontend**: a fourth Storage section, a `lexical_search` latency name, and a Stores used panel.

## Flow

```mermaid diff [BM25 reads from the lexical store]
 flowchart LR
   Ingest[IngestionPipeline] -->|upsert chunks + vectors| VS[(Vector store)]
+  Ingest -->|upsert chunks| LS[(Lexical store: SQLite FTS5)]
   Query[HybridRetriever] --> Vec[VectorRetriever] --> VS
-  Query --> BM[BM25Retriever] -->|fetch all chunks| VS
-  BM --> Cache[LexicalIndexCache + rank_bm25 in RAM]
+  Query --> BM[BM25Retriever] -->|search: MATCH + bm25 weights| LS
   Vec --> Fuse[Rank fusion]
   BM --> Fuse
```

## Watch out

> [!WARNING]
> Push only after module 04 lands. Module 03 changes the `InfrastructureKind` enum, and the pre-push contract check regenerates `schema.gen.ts`.

> [!WARNING]
> Expect a full re-ingest of every default index on the first boot. The lexical store starts empty, so the sync check forces a rebuild with provider cost.

> [!WARNING]
> Drop the retired parameter names on read. Saved experiments and browser overrides still carry `lexical_scorer`, `bm25_term_frequency_saturation` and `bm25_length_normalization`, and `StrategyParameters` forbids extra keys.

> [!WARNING]
> Keep `lexical_scoring` and `document_fetch` in `LatencyComponent`. Saved experiments carry them, and the graph retriever still records `document_fetch`.

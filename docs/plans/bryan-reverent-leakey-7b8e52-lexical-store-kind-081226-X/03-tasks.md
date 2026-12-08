# Implementation Tasks

## Task Breakdown

### [Lexical store port](04-implementation/01-lexical-store-port/spec.md)
- [x] 1. Add the schemas and errors.
- [x] 2. Add the `LexicalStore` base.
- [x] 3. Add `FakeLexicalStore` to `rag_sdk.testing`.
- [x] 4. Register the family in `.importlinter`.
- [x] **Commit.** `feat(lexical-stores): add the lexical store port` ← after steps 1-4

### [SQLite FTS5 lexical store](04-implementation/02-sqlite-fts5-store/spec.md)
- [x] 1. Add the schema helpers.
- [x] 2. Open the connection.
- [x] 3. Implement the write hooks.
- [x] 4. Implement `_search`.
- [x] 5. Implement `_describe_collection` and `_list_collections`.
- [x] **Commit.** `feat(sqlite-fts5): add the sqlite fts5 lexical store` ← after steps 1-5

### [Lexical store infrastructure kind](04-implementation/03-lexical-store-kind/spec.md)
- [x] 1. Add the enum members and the catalog spec.
- [x] 2. Add the settings.
- [x] 3. Build the client in the factory.
- [x] 4. Resolve the kind.
- [x] 5. Re-index on a switch.
- [x] 6. Report health.
- [x] **Commit.** `feat(infrastructure): add the lexical store kind` ← after steps 1-6

### [Storage section for the lexical store](04-implementation/04-storage-ui/spec.md)
- [x] 1. Regenerate the wire types.
- [x] 2. Fill every kind map.
- [x] 3. Add the logo and copy.
- [x] 4. Follow the renamed reindex field.
- [x] 5. Report the store in health.
- [x] **Commit.** `feat(web): show the lexical store on the storage screen` ← after steps 1-5

### [Ingestion writes to the lexical store](04-implementation/05-ingestion-writes/spec.md)
- [x] 1. Extend the pipeline constructor.
- [x] 2. Force a rebuild when the lexical store is out of sync.
- [x] 3. Write in the same steps as the vector store.
- [x] 4. Write the lexical manifest before the vector manifest.
- [x] 5. Wire the server callers.
- [x] **Commit.** `feat(ingestion): write chunks to the lexical store` ← after steps 1-5
- [x] 6. Prune orphaned lexical collections on boot.
- [x] 7. Delete lexical data with a knowledge base or an index.
- [x] 8. Copy lexical collections on make default.
- [x] **Commit.** `feat(knowledge-bases): delete and move lexical collections with their index` ← after steps 6-8

### [BM25 retrieval from the lexical store](04-implementation/06-bm25-retrieval/spec.md)
- [x] 1. Add `lexical_search` to `LatencyComponent`.
- [x] 2. Replace the BM25 parameters.
- [x] 3. Drop retired names on read.
- [x] 4. Rewrite `BM25Retriever._retrieve`.
- [x] 5. Wire the strategy parts.
- [x] 6. Map the latency name in the chart.
- [x] **Commit.** `feat(retrieval): search bm25 through the lexical store` ← after steps 1-6
- [x] 7. Delete the in-memory engine.
- [x] 8. Remove the dependency and the contract entry.
- [x] **Commit.** `refactor(lexical): remove the in-memory bm25 engine` ← after steps 7-8

### [Stores used by an experiment](04-implementation/07-stores-provenance/spec.md)
- [x] 1. Add `StoreProvenance`.
- [x] 2. Build the list in the resolver.
- [x] 3. Save the list on the experiment.
- [x] 4. Show the Stores used panel.
- [x] **Commit.** `feat(experiments): record the stores used by an experiment` ← after steps 1-4

## Task Order

```mermaid
flowchart LR
  M1[01 Port] --> M2[02 FTS5 store] --> M3[03 Kind]
  M3 --> M4[04 Storage UI]
  M3 --> M5[05 Ingestion writes] --> M6[06 BM25 retrieval]
  M3 --> M7[07 Stores used]
```

> [!WARNING]
> Keep the server test harness importable at each commit. `apps/server/tests/conftest.py` builds `IngestionPipeline`, `StrategyComponents` and `ResolvedInfrastructureKey` directly, so modules 03, 05 and 06 must give it a `FakeLexicalStore`.

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
- [x] **Commit the gate's changes.** `fix: {subject}` for bug fixes, `refactor: {subject}` for polish.

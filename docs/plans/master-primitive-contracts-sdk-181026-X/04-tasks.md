# Implementation Tasks

Each module ends green: `uv run pytest` passes and the app boots. Existing tests are ported in the same module that changes the code they import (no shims).

## Task Breakdown

### 01 · Workspace, relocation & tooling
- [x] Confirm `git status` is clean; stop and ask if not
- [x] Create the uv workspace root and the `rag-sdk` / `rag-server` projects; add dependencies and extras with the `uv` CLI
- [x] `git mv` every module per the relocation table; rewrite imports in `packages/` and `tests/`
- [x] Add `rag_sdk/core/logging.py` and switch SDK loggers to it
- [x] Add `pyrightconfig.json`, `.importlinter`, and the new ruff rules; record the pyright baseline
- [x] Update run commands (`rag_server.main:app`) in README / docker-compose where referenced

### 02 · SDK core & tracing
- [x] `Component`, `ModelBackedComponent`, `ManagedClient`, `core/errors.py`, `core/ranking.py`, `FrozenModel`, `Score`, `ModelUsage`, `TokenUsage`
- [x] Tracing ABCs with the guarded template; `NoopTracingRuntime` in `noop.py`; request DTOs
- [x] Port `LangfuseTracingRuntime` to hooks; delete `_GuardedContext`, `_CompositeContext`, `warn_once`
- [x] Migrate every `span` / `generation` / `root_observation` / `score` / `update` call to DTOs

### 03 · Model families
- [x] `LanguageModel`, `EmbeddingModel`, `DecisionModel` ABCs + schemas + errors
- [x] Port the LiteLLM adapters (language model, embeddings, decisions); make the authentication error type required
- [x] `SentenceTransformersEmbeddingModel` with lazy loading; `LazyLoadedModel`, `batched`, `ModelUnavailableError`
- [x] Delete `tracing/wrappers.py`; adapters receive `tracing=`
- [x] Migrate every `complete` / `complete_with_tools` / `embed_*` / `decide` caller

### 04 · Storage families
- [x] `VectorStore` and `GraphStore` ABCs with uniform missing-collection and vendor-error rules
- [x] `CollectionManifest`, `VectorCollection`, request DTOs; delete `CollectionInfo` and `metadata.py`
- [x] Lossless `records.py`; `CollectionNamer`
- [x] Port the 5 vector-store adapters (Chroma on cosine) and the Neo4j adapter
- [x] Collapse `heartbeat` / `is_reachable` into `ManagedClient.is_reachable`; update health + connection testing

### 05 · Knowledge, chunks & chunking
- [x] `chunks/schemas.py` typed model (`ConceptAttributes`, `Chunk`, `ChunkSignals`, `RetrievedChunk`) + `chunks/building.py`
- [x] `KnowledgeBaseLoader` ABC, `OKFKnowledgeBaseLoader`, `ConceptLink`, `ConceptLookup`
- [x] `Chunker` ABC with base-owned chunk construction; one file per chunker; `factory.py` with `assert_never`

### 06 · Retrieval
- [x] `Retriever` ABC, request/result/details schemas, configs, normalized RRF
- [x] `VectorRetriever`, `BM25Retriever` + `LexicalIndexCache`, `HybridRetriever`, `GraphRetriever`, `QueryExpansionRetriever`
- [x] Move retrieval defaults out of `strategies/schemas.py`

### 07 · Reranking
- [x] `Reranker` ABC with fallback-as-state, rescoring, ordering and verdict signals
- [x] Port `LLMListwiseReranker`, `EvidenceJudgeReranker` (shared passage prompts), `LiteLLMReranker`, `CrossEncoderReranker` (sigmoid-normalized)

### 08 · Strategies
- [x] `RAGStrategy` ABC, `StrategyRun`, `AnswerGenerator`, result schemas; drop `providers` from SDK `RAGQuery`
- [x] `RetrieveAndAnswerStrategy` (+4) and `RerankAndAnswerStrategy` (+2) with step names identical to today
- [x] Port the agentic strategy + toolbox (no `StrategyDeps`, typed tool arguments)
- [x] `strategies/catalog.py`; server `execute_query` + `ExecuteQueryRequest`

### 09 · Evaluation
- [x] `HallucinationDetector`, `CorrectnessJudge`, `Metric`, `Gate` ABCs + schemas
- [x] Port metrics into `metrics/*` classes and gates into `gates.py`
- [x] `AnswerEvaluator` + server `AnswerEvaluatorFactory`; delete `service.py` and `EvaluationDeps`
- [x] Port the LettuceDetect detector and `DecisionCorrectnessJudge`

### 10 · Ingestion
- [x] Move `IngestionPipeline` into the SDK with `IngestionConfig` / `IngestionRequest` / typed `IngestionReport`
- [x] Manifest persistence plus automatic rebuild of collections that have no manifest
- [x] Split errors into `EmbeddingModelMismatchError` / `EmbeddingDimensionsChangedError`; update server call sites
- [x] Gate: pyright strict on `rag_sdk` reports 0 errors; the 3 SDK import contracts pass

### 11 · App database repositories
- [x] Merge into `app_database/` with `AppDatabase`, `ExecutionHistoryStore`, `EvaluationDatasetStore` ABCs
- [x] Move `SingleExecution` / `ExecutionRecord` to the application layer (fixes infrastructure → application import)
- [x] Port the SQL and Mongo implementations to hooks with uniform unknown-id errors

### 12 · Generic connections
- [x] Unified `schema.sql`, shared schemas, `ConnectionStore` ABC, single `SQLiteConnectionStore`
- [x] `legacy_migration.py` (one-shot, idempotent, in one transaction)
- [x] Split catalogs into `infrastructure/catalogs/*`
- [x] `ConnectionService` base; provider and infrastructure services as subclasses; one env/builtin discovery
- [x] Delete `infrastructure/provider_connections/` and the duplicated helpers

### 13 · Server wiring
- [x] `ClientCache`; typed `ProviderFactory` and `InfrastructureFactory` (no `cast`, no unions)
- [x] `StrategyFactory` + `StrategyComponents`; rewrite the composition getters
- [x] Rewrite both connection-testing modules on the typed builders / `ManagedClient`
- [x] Gate: pyright 0 errors, all 4 import-linter contracts kept, ruff clean, pytest green, `/health` OK, grep gates

### 14 · Wire contract & frontend
- [x] Update `rag-frontend` types and components for `concept` / `signals` / `model_calls` / check shapes
- [x] Typecheck the frontend; run all 7 strategies end-to-end from the UI

### 15 · CLAUDE.md
- [x] Write `rag-backend/CLAUDE.md` from the final tree (layout, rules, family pattern, contracts, checklist, commands, migrations)

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.

## Task Order

```
01 ─► 02 ─► 03 ─┬─► 04 ◄─► 05 ─► 06 ─► 07 ─► 08 ─► 09 ─► 10 ─┐
                │                                             ├─► 13 ─► 14 ─► 15 ─► Quality Gate
                └──────────────► 11 ─► 12 ────────────────────┘
```

Implement 04 and 05 together: `vector_stores.schemas` needs `Chunk` and `ConceptLink`. 11 and 12 depend only on 01 and 02, so they can run in parallel with 04–10.

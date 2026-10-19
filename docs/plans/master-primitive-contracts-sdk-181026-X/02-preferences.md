# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Equilibrado
- **Detail Level**: Detailed

## 💬 Q&A and Rationale

### 🏷️ Baseline & Scope

**Q:** The provider + infrastructure layer work was uncommitted. How should the refactor start?
**A:** "This was already committed, so, ignore this."
**Decision:** No baseline task. Note: at planning time `git status` still showed the infrastructure-layer files (`infrastructure/connections/`, `infrastructure/database/`, new stores, `api|application|domain/infrastructure/`) as untracked/modified on top of `d9efcc7`. The implementer verifies `git status` is clean before module 01 and stops to ask if it is not.
**Rejected:** Planning a commit task — user explicitly declined.

**Q:** Which primitive families are in scope?
**A:** All: retrieval core, model providers, storage clients, connections + metrics — "infrastructure too, we need polished classes in general".
**Decision:** Every class family in the backend is in scope, including server-side repositories (app database, execution history, datasets), connection stores/services, factories and tracing.
**Rejected:** Partial scope — user wants a uniformly polished codebase.

### 🏷️ Structure & Packaging

**Q:** Target folder structure?
**A:** SDK package split now (`rag_sdk/` + `rag_server/`).
**Decision:** Two top-level importable packages; `rag_sdk` never imports `rag_server`.
**Rejected:** Keeping the 4 flat packages — SDK boundary would stay implicit.

**Q:** Where do vendor adapters live?
**A:** In `rag_sdk` as integrations, each behind an optional extra.
**Decision (refinement, flag to user if they object):** adapters live **vendor-first** at `rag_sdk/integrations/<vendor>/` (e.g. `integrations/qdrant/vector_store.py`, `integrations/litellm/embedding_model.py`) instead of `rag_sdk/<family>/integrations/<vendor>.py`. Reason: one folder per optional extra (import-linter can then enforce "only `rag_sdk.integrations.qdrant` imports `qdrant_client`"), and shared vendor plumbing (LiteLLM runtime, retries, error translation, costs) gets a single home instead of being imported across four families.
**Rejected:** Server-only adapters; a third package.

**Q:** Packaging?
**A:** uv workspace with two projects.
**Decision:** Root `pyproject.toml` = workspace + dev tooling; `packages/rag-sdk/pyproject.toml` (src layout, extras), `packages/rag-server/pyproject.toml` (depends on `rag-sdk[all]`).
**Rejected:** One project / two packages — SDK extraction would need a later split.

**Q:** Compatibility shims during migration?
**A:** No shims, clean cut.
**Decision:** Old modules/names are deleted in the same module that replaces them; all callers and existing tests are updated in that module.
**Rejected:** Temporary re-exports.

### 🏷️ Contract Mechanics

**Q:** How should the ABCs enforce the public contract?
**A:** Template method.
**Decision:** Public operation = `@typing.final` concrete method on the base class; implementation = protected `@abstractmethod` hook prefixed `_`. Subclasses use `@typing_extensions.override` on hooks (Python 3.11 floor).
**Rejected:** Pure abstract public methods — shared rules would be duplicated per implementation.

**Q:** Public method I/O?
**A:** Request/result DTOs.
**Decision:** Exactly one frozen pydantic request model in, one frozen result model out, per operation. Lifecycle/catalog calls that take a single identifier keep a plain `str` parameter (`describe_collection(collection: str)`), identical across implementations.
**Rejected:** Keyword args; plain returns.

**Q:** Implementation-specific tuning (BM25 k1/b, graph hops, RRF constant)?
**A:** Constructor-bound config.
**Decision:** Each implementation takes a frozen `*Config` model at construction. Strategies/retrievers are built per query by `rag_server` factories from the query's typed parameters. Heavy state (BM25 lexical index) lives in an injected shared `LexicalIndexCache`.
**Rejected:** Per-call options union; generic base classes.

### 🏷️ Behaviour Contracts

**Q:** Where does tracing live?
**A:** In the base template.
**Decision:** `Component` base accepts `tracing: TracingRuntime | None`; every `@final` operation opens `<family>.<operation>` (spans) or a generation (language/decision models). `infrastructure/tracing/wrappers.py` is deleted.
**Rejected:** Generic decorator wrappers.

**Q:** Score contract?
**A:** Normalized [0,1], higher is better.
**Decision:** Base classes validate with `ensure_unit_interval_scores`; adapters normalize (Chroma created with cosine space, cosine similarity mapped `(1 + cos) / 2`, cross-encoder logits through a logistic, LLM 0–10 scores divided by 10 and clamped, BM25 divided by per-knowledge-base max, RRF divided by its theoretical maximum). Previous stage score is kept in `signals.retrieval_score`.
**Rejected:** Raw scale with declared `score_scale`.

**Q:** Reranker / LLM-judge failures?
**A:** Errors as result state.
**Decision:** Implementations raise `RerankingFailedError`; `Reranker.rerank` catches only that and returns `RerankResult(status="fallback", error=..., chunks=input order, signals.ranking_fallback=True)`. Authentication errors propagate.
**Rejected:** Always raise; per-call config.

**Q:** Vector stores on missing collections / vendor errors?
**A:** Empty reads + wrapped errors.
**Decision:** Hooks raise `CollectionNotFoundError` (SDK-internal) which the base converts to empty/no-op/`None`; vendor exceptions declared per adapter in `vendor_errors: ClassVar[tuple[type[Exception], ...]]` are wrapped into `VectorStoreOperationError`. Same pattern for `GraphStore`.
**Rejected:** Raising `CollectionNotFoundError` to callers.

### 🏷️ Domain Shapes

**Q:** Strategy dependencies?
**A:** Explicit typed constructors.
**Decision:** Each strategy declares exactly the ABCs it needs plus its typed parameters; `StrategyDeps` and `RAGStrategy.retrieve_hybrid_fused` are deleted (hybrid fusion becomes `HybridRetriever`, query expansion becomes `QueryExpansionRetriever`). `rag_server.application.strategies.factory.StrategyFactory` builds strategies per query.
**Rejected:** Typed context object.

**Q:** Replacement for `RetrievedChunk.metadata`?
**A:** Typed fields.
**Decision:** `Chunk.concept: ConceptAttributes`, `RetrievedChunk(Chunk)` adds `score` and `signals: ChunkSignals`. Frontend reads the typed shape.
**Rejected:** Dict with central keys.

**Q:** Must the HTTP contract stay byte-compatible?
**A:** Break, update frontend too.
**Decision:** Module 14 updates `rag-frontend` (`src/lib/schemas.ts`, `Pipelines.tsx`, `answerPrompt.ts`, `run/walkthrough.ts`, `run/trace.ts`).
**Rejected:** Stable wire.

**Q:** Duplicated connection stacks?
**A:** Generic connection module.
**Decision:** One `ConnectionStore` ABC + one SQLite implementation over unified tables with a `connection_domain` column, one `ConnectionService` base; providers and infrastructure subclass it with their catalogs, defaults and probes. One-shot legacy-table migration.
**Rejected:** Shared helpers but two stores.

### 🏷️ Enforcement & Docs

**Q:** Static enforcement?
**A:** pyright strict on `rag_sdk`, import-linter contracts, ruff rule additions — "also add all this new context for the project structure in the CLAUDE.md".
**Decision:** All three tools + a project `CLAUDE.md` (module 15) describing layout, family contract pattern, naming and where things go. (User explicitly asked for this documentation file, overriding the plan skill's no-docs default.)
**Rejected:** —

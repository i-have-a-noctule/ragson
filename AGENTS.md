# rag-architectures

## Purpose

The core purpose of this project is to let the user compare RAG pipeline configurations on the same testset, as easily as possible. Every feature, API and screen serves this goal. A comparison can be:

- Different architectures (simple, hybrid BM25, hybrid with rerank, evidence judge, knowledge graph, agentic).
- The same architecture with query enrichment techniques on or off: routing to root folders, rewriting, decomposition, expansion, hypothetical answer.
- The same architecture with a different configuration: chunking and index, candidate count, passages sent to the agent (`top_k`), a minimum similarity score for a passage to reach the model, models.
- A single-variable sweep: one baseline configuration with exactly one parameter changed across runs, so the effect of that parameter is isolated.

Every comparison must show, without manual work: which configuration wins on which metric, the latency of each pipeline stage, the cost, and the cause of a failed or slow case. **Experiments**, the first sidebar section, is the core of the product: a comparison of contenders on one testset: one quality verdict, the head to head win rate of each pairing, and the latency of each stage. Judge every UI and API change by how much easier it makes this comparison.

## Layout

Monorepo: a uv workspace (root `pyproject.toml`) for Python and a pnpm workspace (`pnpm-workspace.yaml`) for JavaScript. Run every command from the repo root; `.env`, `data/` and `examples/` live there. `data/` is local and ignored; the demo knowledge base and testset ship in `examples/`, and `scripts/ensure-examples.sh` (run by `make install`, `make up` and `make dev`) copies the demo knowledge base into `data/knowledge_bases/` once.

| Path | Package | Import name | Role |
|---|---|---|---|
| `packages/rag-sdk` | `rag-sdk` | `rag_sdk` | Open-source, framework-free RAG primitives: contracts (ABCs), schemas, vendor integrations behind optional extras, and test fakes |
| `apps/server` | `rag-server` | `rag_server` | FastAPI app: HTTP API, composition root, orchestration, persistence, connection management |
| `apps/web-frontend-ui` | `web-frontend-ui` | — | Vite + TanStack Router/Query UI; see `apps/web-frontend-ui/project-architecture.md` and the root `DESIGN.md` (tokens and roles in `apps/web-frontend-ui/src/shared/styles/tokens.css`). Brand assets (logos, icons, favicon, social card, loaders) live in `apps/web-frontend-ui/public/brand/`, described in its `README.md` |
| `apps/site` | `site` | — | Astro + Starlight public site: the landing page at `/` (Starlight is set up for the documentation, which has no pages yet), static for Cloudflare Pages; see `apps/site/README.md`. Its icons follow `ICONS.md` and its vendor marks come from `apps/web-frontend-ui/public/logos` |

**Every change in `apps/web-frontend-ui` must follow @apps/web-frontend-ui/project-architecture.md** (layers, feature folders, backend connection, rules, and the change checklist). Check a change against it before calling it done. If a change needs to break a rule, update that document in the same change and explain why.

`rag_sdk` families: `core`, `tracing`, `knowledge`, `chunks`, `chunking`, `language_models`, `prompts`, `embeddings`, `embedding_batches`, `decisions`, `vector_stores`, `graph_stores`, `lexical_stores`, `retrieval`, `reranking`, `strategies`, `evaluation`, `ingestion`, `testing`, `integrations/<vendor>` (`chroma`, `qdrant`, `pgvector`, `pinecone`, `weaviate`, `neo4j`, `sqlite_fts5`, `litellm`, `sentence_transformers`, `lettucedetect`, `pydantic_ai`).

`rag_server` layers, top to bottom: `main` → `api` → `composition` → `application` → `agents` → `infrastructure` → `config`. A layer imports only the layers below it.

Tests live next to their package: `packages/rag-sdk/tests` (never import `rag_server`) and `apps/server/tests`. Fakes that subclass the SDK ABCs live in `rag_sdk.testing` (one module per family); the server test harness (`TestHarness`, `build_harness`, dependency overrides) lives in `apps/server/tests/conftest.py`.

## Dependency rules (enforced by `uv run lint-imports`)

- `rag_sdk` never imports `rag_server`.
- SDK families never import `rag_sdk.integrations`; integrations import families, never the reverse.
- Vendor SDKs (`chromadb`, `qdrant_client`, `pinecone`, `weaviate`, `neo4j`, `litellm`, `sentence_transformers`, `lettucedetect`, `pydantic_ai`, …) are imported only inside their `rag_sdk/integrations/<vendor>/` package. The one exception is `pydantic_ai` in `rag_server/agents`, which builds agents on it.
- `rag_server` layers follow the order above.

## Family contract pattern

Every family has:

- `base.py`: the ABC only.
- `schemas.py`: frozen pydantic DTOs (`FrozenModel`), the `<Family>Name` StrEnum, and configs.
- `errors.py`: the family's error hierarchy, rooted at `RagSdkError`.
- One file per implementation, grouped in the family's role folder (`chunkers/`, `retrievers/`, `rerankers/`, `evaluators/`, `rag_strategies/`, `metrics/`); shared helpers stay at the family root.

Rules:

- The public operation is a `@final` method on the base. It takes one frozen request DTO and returns one frozen result DTO.
- Implementations override only `_`-prefixed `@abstractmethod` hooks, always marked `@override`.
- Every implementation declares `name: ClassVar[<Family>Name]`.
- Constructors are keyword-only. Tuning lives in a frozen `*Config`.
- Tracing is injected through `Component(tracing=...)`; the base opens the span, so hooks never trace.
- Clients that own a connection extend `ManagedClient`: `is_reachable` / `server_version` / `close` are final; implement `_ping` / `_server_version` / `_close`; declare `vendor_errors`.
- Long operations report progress through a keyword-only `progress: ProgressListener` (`rag_sdk/core/progress.py`): `BundleComposer.compose` and `IngestionPipeline.ingest`. It is the one exception to "one request DTO", because a callback isn't request data. Step names (`segmenting`, `cataloguing`, `chunking`, `embedding`, …) are a wire contract with `apps/web-frontend-ui` (`features/knowledge-bases/model/progress-steps.ts`).

Canonical example:

```python
class Retriever(Component):
    family: ClassVar[str] = "retrieval"
    name: ClassVar[RetrieverName]

    @final
    def retrieve(self, request: RetrievalRequest) -> RetrievalResult:
        with self._tracing.span(SpanRequest(name=self.span_name(self.name))) as observation:
            ranking = self._retrieve(request)
            ...  # base orders candidates, enforces [0, 1] scores, cuts to top_k, records usage

    @abstractmethod
    def _retrieve(self, request: RetrievalRequest) -> Ranking: ...
```

`prompts` is the one non-`Component` family besides `tracing`: a `Prompt` is a stateless renderer of a frozen request DTO into two messages. `instruction(request)` is the system message and never holds a per-call value (a count, a limit, the question), so providers can cache it as a shared prefix; `data(request)` is the user message with every per-call value, led by a `Today's date: …` line only when the prompt sets `shows_date` (answers, the evidence judge, testset generation). `version(request)` is a hash of the instruction. Concrete prompts live co-located with their consumer family (e.g. `reranking/prompts.py`). Every LLM call sends `prompt.completion_request(request)` (pydantic_ai agents take the instruction as `instructions` and the data as the run prompt), so `CompletionRequest.prompt_name` and `prompt_version` reach traces, `RAGResult.prompt_versions` and each experiment `Contender.prompt_versions`. The prompts that write the final answer (generate, cite first, navigate, forced) share `ANSWER_CONTRACT` and `REFUSAL_SENTENCE` from `answering/contract.py`, so contenders differ by retrieval, not by answer rules. `ModelUsage.cached_prompt_tokens` counts the prompt tokens a provider read from its cache; LiteLLM's `response_cost` already prices them at the cached rate.

## Agents

- Agents live in `rag_server/agents/<agent_name>/`, one folder per agent. Layer order: `application` → `agents` → `infrastructure`. Agents never import `application`, `api` or `composition`; application resolves models, loads data and passes them in.
- Anatomy:
  - `schemas.py`: frozen output and input models.
  - `prompts.py`: `rag_sdk.prompts.base.Prompt` subclasses, one per `PromptName`.
  - `agents.py`: functions that build a fresh `pydantic_ai.Agent` per run.
  - `tools.py`: the deps dataclass and the tool functions, which read only deps.
  - `errors.py`: the agent's errors. Pydantic AI's `AgentRunError` is translated here, so application never imports `pydantic_ai`.
  - One entry module (`pipeline.py` or `planner.py`) that application calls.
  - Pure helpers next to them, each with a test.
- Models: an agent's model is always `LanguageModelAgentModel(language_model=..., prompt_name=...)` from `rag_sdk.integrations.pydantic_ai`, wrapping a `LanguageModel` that application resolved through `ProviderSelectionResolver` and `ProviderFactory`. There is one LLM configuration for single calls and agents. Never construct `pydantic_ai` providers or read credentials. Use one adapter per agent run, never shared between concurrent runs.
- Every run passes `usage_limits=UsageLimits(request_limit=settings.agent_request_limit)` and the agent is built with `retries={"output": settings.agent_output_retries}`. Results report usage from `adapter.usage` (SDK `ModelUsage`, with cost), not Pydantic AI's `RunUsage`.
- Structured output uses Pydantic AI's output tool; the adapter sends `tool_choice="required"` when the agent allows no text output. Models whose litellm catalog entry says `supports_function_calling: false` are refused before the run (`tool_calling_support` in `application/providers/model_listing.py`); an unknown value is allowed.

## Behaviour contracts

- Every score is in `[0, 1]`, and higher is better. The bases check this (`ensure_unit_interval_scores`).
- Rerank failures are state, not exceptions: `RerankResult.status == "fallback"`, with the original order and `signals.ranking_fallback = True`.
- Vector, lexical and graph stores return empty reads for missing collections. Vendor errors are wrapped in `VectorStoreOperationError` / `LexicalStoreOperationError` / `GraphStoreOperationError`.
- BM25 runs in the lexical store (`lexical_store` kind, built-in `builtin:sqlite_fts5` at `./data/lexical.sqlite3`). Ingestion writes every chunk to it in the same steps as the vector store, and each lexical collection is named after its vector collection plus a digest of its vector store connection (`lexical_collection_name_for`), so the same index in two vector stores keeps two lexical copies. The `LexicalStore` base divides each score by the top score of the search, so BM25 scores are relative to the best passage.
- Authentication errors (`ProviderAuthenticationError` subclasses) always propagate; they are never swallowed into fallbacks.
- Every result that consumed a model carries `usage: ModelUsage`. Strategies sum it into `TokenUsage.model_calls`.
- Chunk data is typed: concept attributes go in `Chunk.concept`; retrieval/rerank/agent annotations go in `RetrievedChunk.signals`. No free-form metadata dicts.
- `ConceptFilter` (on `RAGQuery`, `RetrievalRequest`, `VectorQueryRequest`) restricts retrieval by concept type, tags, status, trust tier and root folder (the first folder of `concept_path`; any-of within a field, all fields combined), and can exclude chunks whose `stale_after` has passed at query time. Vector stores filter natively before `top_k`; the `Retriever` base drops anything outside the filter, so every retriever honours it. Stores keep these attributes as flat record fields (`vector_stores/records.py`); Chroma stores each tag as a `tag:<name>` boolean key because servers before 1.5 reject list metadata. The agentic strategy's `read_concept`, `follow_links`, `read_document` and `query_table` tools are not filtered.
- Trace step names (`retrieve.vector`, `fuse.reciprocal_rank_fusion`, `rerank.cross_encoder`, …) and span names (`<family>.<operation>`) name the stages in traces. The latency component names in `RAGResult.latency_breakdown` (`query_embedding`, `vector_search`, `answer_generation`, …) are a wire contract with `apps/web-frontend-ui` (`features/experiments/model/stage-latency.ts`), which groups them into the stages of the Latency by stage chart.
- RAG strategies declare the components they need as `requirements: ClassVar[frozenset[StrategyRequirement]]`. The server derives availability from those declarations everywhere: the factory refuses to build a strategy whose requirements are unmet (`StrategyUnavailableError`), and the strategy catalog endpoint marks it unavailable with the matching `REQUIREMENT_UNAVAILABLE_REASONS` entry.
- Query enrichment (`rag_sdk.query_enrichment`) changes only what retrieval searches. A contender's `query_enrichment` turns techniques on, and `QueryEnrichmentChain` runs them in `ENRICHMENT_ORDER` (routing, rewriting, decomposition, expansion, hypothetical answer). `EnrichedRetriever` wraps the retriever of every architecture except agentic, which supports only rewriting (`supported_enrichments`). Rerank, the answer and the judge keep the original question, so `RAGResult.query` is never enriched; `RAGResult.enrichment` holds the search queries and folders. LLM techniques use the `enrichment_llm` role, which falls back to `llm`; routing uses the shared `decision` role and asks it about the root folders of the knowledge base. An enrichment failure fails the run. `GET /rag/query-enrichment` lists the techniques, and the trace step names `enrich.<technique>` and the latency component `query_enrichment` are wire contracts with `apps/web-frontend-ui`.
- `MetricValue` carries a `reason` (deterministic template from the metric's evidence); `AnswerEvaluation.metric_reasons` surfaces them per answer.
- An `Experiment` (named evaluation) is a list of **contenders** run over the same testset cases. Each `Contender` has its own `contender_id`, strategy, `index_id`, `vector_store_connection_id` (the vector store that holds its index; none means the active one), `parameters` and effective `provider_selections` (the experiment's shared `provider_selections` merged role by role with the contender's overrides), so one strategy can appear twice with one value changed. The `decision` role (the correctness judge) is chosen only in the shared selections, so every contender is judged by the same model. The experiment persists its contenders, shared selections, `execution_tuning`, `baseline_contender_id` and full results via the `ExperimentStore`, and is addressable/comparable by `experiment_id`. Scorecards are one per contender (`StrategyScorecard.contender_id`). Experiments saved before contenders are converted on read (`application/jobs/legacy_experiments.py`). The word "experiment" never refers to a single run — a run is a `StrategyRun`, and it names its contender.
- The judge is an `AnswerJudge`: one decision call per answer asks correctness, completeness, faithfulness to the retrieved passages and relevance (the last two only without a case). Each criterion is its own metric, and `correctness_probability` keeps its name because stored experiments read it. A finished experiment records its judge in `Experiment.judge` (model, prompt version, judged answers, cost), and `POST /experiments/{id}/rescore` evaluates its stored answers again; the stored payload changes only when every answer was evaluated and judged. Never remove or rename a metric literal: stored experiments validate their keys against them. `make check-judge` measures the judge against `rag_server/judge_check/golden_set.json` with the real decision model, so it stays out of `make check`.
- Index builds embed through the provider Batch API when the embedding provider type has `supports_embedding_batches` (OpenAI, Azure OpenAI, OpenRouter), `EMBEDDING_BATCHES_ENABLED` is on and the build has at least `EMBEDDING_BATCH_MIN_CHUNKS` chunks. `IngestionPipeline.wait_for_provider_batch` chunks, submits and waits outside the knowledge base lock and leaves the live index in place; the `ingest` that follows takes the lock, deletes the old collection, reads the finished batch from its checkpoint page by page (`EmbeddingBatchClient.outcome_pages`), writes each page before it reads the next, and embeds every chunk the batch did not return with the synchronous API. Queries, previews, bootstrap and Add documents stay synchronous. The pending build and its `EmbeddingBatchCheckpoint` live in the app database (`pending_index_builds`, `embedding_batch_checkpoints`), so a restart resumes the build and polls the paid batch instead of submitting a new one; a resume whose connection or knowledge base is gone forgets the row, and a transient failure keeps it for the next boot. A transient poll error keeps the batch open; a batch submit is never retried, because a retry after a lost response can pay twice. The progress step `embedding_batch` is a wire contract with `apps/web-frontend-ui` (`features/knowledge-bases/model/progress-steps.ts`).
- There is no execution history: `/rag/execute` answers one question and scores its trace in the background, and experiments are the only saved runs. The old `executions` table/collection is no longer read or written, and nothing drops it.

## Adding a new implementation

1. Subclass the family ABC in `rag_sdk/<family>/<role>s/<name>.py`, or in `rag_sdk/integrations/<vendor>/` if it needs a vendor SDK.
2. Add the member to `<Family>Name` and set `name`.
3. Implement the hooks with `@override`. Clients also declare `vendor_errors`.
4. New vendor dependency: `uv add --package rag-sdk --optional <extra> <dependency>`, then add it to the `all` extra.
5. Wire it in the matching server factory (`rag_server/application/providers/factory.py` or `rag_server/application/infrastructure/factory.py`), plus the catalog entry in `rag_server/infrastructure/catalogs/`.
6. New vendor SDK: add it to the forbidden modules of the "vendor SDKs only inside their integration" contract in `.importlinter`.
7. Add a fake to `rag_sdk/testing/<family>.py` or a test under the owning package's `tests/`; run `make check`.

## Where things go

| Kind of code | Location |
|---|---|
| DTO / config / name enum | `<family>/schemas.py` (server: `<domain>/schemas.py`) |
| Domain error | `<family>/errors.py` (server: `<domain>/errors.py`) |
| Port (ABC) | `<family>/base.py` |
| Static catalog (provider / infrastructure / local model types) | `rag_server/infrastructure/catalogs/*_catalog.py` |
| Runtime tracker (jobs, downloads, index builds, database copy) | `rag_server/application/<domain>/registry.py` |
| Orchestration / use case | `rag_server/application/<domain>/service.py` |
| Object construction | `rag_server/application/<domain>/factory.py`, `rag_server/composition.py` |
| HTTP request/response models | `rag_server/api/<area>/schemas.py` |
| Persistence | `rag_server/infrastructure/app_database/`, `rag_server/infrastructure/connections/` |

## Commands

```bash
make install            # uv sync + pnpm install
make dev                # dev-server + dev-web in one terminal; Ctrl+C stops both
make dev-server         # uvicorn rag_server.main:app --reload
make dev-web            # vite dev
make test               # or test-sdk / test-server
make lint               # ruff, ruff format --check, pyright (strict on rag_sdk), lint-imports
make format
make check              # lint + test + build-web
```

- Add or remove dependencies only through the CLIs: `uv add --package <rag-sdk|rag-server> ...` and `pnpm --filter web-frontend-ui add ...`; never by editing `pyproject.toml` or `package.json`.
- If imports of `rag_sdk` / `rag_server` fail with `ModuleNotFoundError`, macOS may have hidden the editable-install `.pth` files. The Makefile already exports `PYTHONPATH=packages/rag-sdk/src:apps/server/src`; prefix raw `uv run` commands with it.

## Data migrations (automatic, on boot)

- **Vector collections**: on first boot after the SDK refactor, bootstrap rebuilds each knowledge base's **default** index when its collection has no `CollectionManifest`. That covers the legacy metadata format, including old Chroma L2 collections, which are recreated with cosine distance. This re-embeds whole knowledge bases once, so expect provider cost and time. Later boots are incremental. Legacy non-default index variants are not rebuilt and no longer appear in `GET /indexes`; rebuild them from the UI. A rebuild deletes the old collection before embedding, so a provider outage during that first boot leaves the knowledge base un-ingested until the next successful ingest.
- **Testsets (formerly datasets)**: testsets were called datasets. Before the tables are created, `sql/testset_rename.py` renames the tables `datasets`, `dataset_cases` and `dataset_knowledge_bases`, their `dataset_id` columns, the experiments' `dataset_id` and `dataset_name` columns, the old indexes and the Postgres source constraint. Saved experiment payloads, legacy rows and testset files (seed, import) still load with `dataset_id` / `dataset_name`, through `TESTSET_ID_KEYS` and `TESTSET_NAME_KEYS` in `infrastructure/app_database/schemas.py`; new data is written with `testset_*`. The web UI redirects old `/datasets/*` links to `/testsets/*`. The settings were renamed without a fallback (`EVALUATION_TESTSETS_DIRECTORY`, `TESTSET_GENERATION_*`, `TESTSET_UPLOAD_MAX_BYTES`), so an old `DATASET_*` override in `.env` is ignored. Because `testset` starts like a test name, pytest collects only `test_*` functions and no classes (root `pyproject.toml`).
- **Lexical store**: each lexical collection keeps a manifest with the `last_ingested_at` of its vector collection. When it is missing or differs (an empty lexical store, a switch to another lexical store, a failed ingest), the next ingest rebuilds that index in full, embeddings included. The first boot after the lexical store was added rebuilds every default index once, so expect provider cost and time. The retired BM25 parameters (`lexical_scorer`, `bm25_term_frequency_saturation`, `bm25_length_normalization`) are dropped when saved experiments and browser overrides are read.
- **Lexical collection names**: lexical collections were named exactly like their vector collection. On boot, before bootstrap, `knowledge_bases/lexical_migration.py` copies each one without a store digest to its name for the active vector store and deletes the old one, so no index is re-embedded.
- **Filterable chunk records**: `CollectionManifest.record_format_version` 2 marks collections whose records carry the flat concept fields, and version 3 adds `root_folder`. The SQLite lexical store adds the `root_folder` column on open and fills it from each stored chunk. The next ingest of an older collection re-upserts (and re-embeds) every chunk without deleting the collection; bootstrap does this for each default index on boot. Until then, a filtered query against it raises `ConceptFilterUnsupportedError` (HTTP 409 on `/rag/execute`). Ingestion also re-upserts chunks whose concept attributes changed, not only their text.
- **Uploaded knowledge bases (CER-88)**: a knowledge base is now its uploaded files, unchanged, in an OKF 0.3 folder tree, each with a generated metadata file `<file name>.md` (`resource: <file name>`) and its parse in the hidden `.parsed/` folder. On boot, before the ingestion, `knowledge_base_drafts/legacy_layout.py` rebuilds each uploaded knowledge base still in the old layout (split concepts in the bundle, originals in `knowledge_base_uploads/<id>/originals/`) from its originals with its stored organiser (local clustering when its model is unreachable), writes `asset_path` into each manifest document, then removes `originals/`, `converted/` and `tables.sqlite3` from its uploads; its default index is rebuilt, so expect provider cost and time. Old testsets of a rebuilt knowledge base lose the expected sources that named split concepts. A failed rebuild leaves that knowledge base in the old layout and logs `legacy_knowledge_base_migration_failed`. The SQL tables of spreadsheets are index data in `index_tables_directory/<id>.sqlite3`, written from the parses by each ingestion.
- **MongoDB app database (removed)**: the app database is SQLite or PostgreSQL. On boot, `remove_retired_connections` deletes saved `mongodb` infrastructure connections and clears any default that names them, so the database falls back to its default connection. Data stored in MongoDB is not copied; copy it to another database before you upgrade.
- **Default stores in Docker (CER-118)**: `docker-compose.yml` starts Memgraph (the default graph store, `MEMGRAPH_URI`) instead of Neo4j, and PostgreSQL as the app database (`DATABASE_CONNECTION_ID=env:postgres`). No code copies data: an existing install starts empty in PostgreSQL and Memgraph. To keep the old data, copy the app database from Storage before you switch, or start fresh with `docker compose down -v` and remove `data/*.sqlite3`. Run `docker compose up --remove-orphans` once, because an old `rag-neo4j` container holds port 7687. Without Docker, SQLite stays the app database.
- **Connections**: the six legacy tables (`provider_connections`, `provider_connection_status`, `provider_role_defaults`, `infrastructure_connections`, `infrastructure_connection_status`, `infrastructure_kind_defaults`) are migrated once, in one transaction, into `connections` / `connection_statuses` / `connection_defaults` in `data/providers.sqlite3`. Back that file up before upgrading an existing install.

## Conventions

Follow the global guidelines (`~/.claude/CLAUDE.md`). In short: spell names out (`knowledge_base_id`, never `kb_id` or `rrf_k`); log structured events (`logger.info("event_name", key=value)`); no comments unless they explain a non-obvious why; no `cast`, no `getattr` outside vendor-boundary parsing, no `dict[str, object]` bags, no `except Exception` outside the documented vendor boundaries the experiment run boundary (`_run_and_evaluate` in `application/jobs/service.py`, where one broken run must fail alone instead of cancelling every parallel case) and its re-score twin (`_reevaluate_run`, where the failure becomes the reason the re-score keeps the old scores).

Frontend: follow `DESIGN.md` "Earned containers". Before you call a UI change done, name the role of every frame (fill with radius, stroke, or both) you added; remove any frame that has none, and never put a frame inside a frame except a control or the current selection.

Frontend: follow the button weight ladder in `DESIGN.md` section 7. Every `Button` states its `variant`; use `primary` once per screen, `secondary` once per region, `quiet` for Cancel, Back and Try again, and only `text` or `IconButton` on rows, cards and table rows. Destructive actions go through `ConfirmButton` with `tone="danger"`. Before you call a UI change done, name the rung of every button you added. Every text action and link carries an icon, and every list of records is the official `DataTable` (`DESIGN.md` section 7).

Frontend: follow the predictability rules in `DESIGN.md` section 8: one name, one format and one place per thing on every screen; contenders and records by name, never by number; one verdict per screen; coral only for failures; paid work shows its size first. Before you call a UI change done, check each label, number, action and colour you added against them.

Frontend: follow the navigation levels in `DESIGN.md` section 6. The sidebar opens a section (level 1); a detail, an editor or a chooser with its own actions is a child route of that section with a `BackLink` (level 2); a drawer or a dialog does one short task (level 3) and never opens another drawer or dialog. The primary action of a section screen always opens a level 2 screen, never a drawer or a dialog. Before you call a UI change done, name the level of every screen, drawer and dialog you added.

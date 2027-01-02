# ragson

## Purpose

The core purpose of this project is to let the user compare RAG pipeline configurations on the same testset, as easily as possible. Every feature, API and screen serves this goal. A comparison can be:

- Different architectures (simple, hybrid BM25, hybrid with rerank, evidence judge, knowledge graph, entity graph, just grep).
- The same architecture with query enrichment techniques on or off: routing to root folders, rewriting, decomposition, expansion, hypothetical answer.
- The same architecture with a different configuration: chunking and index, document parser, vector size and vector format, candidate count, passages sent to the agent (`top_k`), a minimum similarity score for a passage to reach the model, models.
- A single-variable sweep: one baseline configuration with exactly one parameter changed across runs, so the effect of that parameter is isolated.

Every comparison must show, without manual work: which configuration wins on which metric, the latency of each pipeline stage, the cost, and the cause of a failed or slow case. **Experiments**, the first sidebar section, is the core of the product: a comparison of contenders on one testset: one quality verdict, the head to head win rate of each pairing, and the latency of each stage. Judge every UI and API change by how much easier it makes this comparison.

## Layout

Monorepo: a uv workspace (root `pyproject.toml`) for Python and a pnpm workspace (`pnpm-workspace.yaml`) for JavaScript. Run every command from the repo root; `.env`, `data/` and `examples/` live there. `data/` is local and ignored; the demo knowledge base and testset ship in `examples/`, and `scripts/ensure-examples.sh` (run by `make install`, `make dev` and the server container) copies the demo knowledge base into `data/knowledge_bases/` and its upload manifest (`preloaded`, an OKF bundle) into `data/knowledge_base_uploads/` once.

| Path | Package | Import name | Role |
|---|---|---|---|
| `packages/sdk` | `ragson-sdk` | `ragson_sdk` | Open-source, framework-free RAG primitives: contracts (ABCs), schemas, vendor integrations behind optional extras |
| `packages/testkit` | `ragson-testkit` | `ragson_testkit` | The pytest plugin of the tests: the containers, the WireMock lanes and a real server process. It never imports `ragson_sdk` or `ragson_server` |
| `apps/server` | `ragson-server` | `ragson_server` | FastAPI app: HTTP API, composition root, orchestration, persistence, connection management |
| `apps/console` | `console` | — | Vite + TanStack Router/Query UI; see `apps/console/project-architecture.md` and the root `DESIGN.md` (tokens and roles in `apps/console/src/shared/styles/tokens.css`). Brand assets (logos, icons, favicon, social card, loaders) live in `apps/console/public/brand/`, described in its `README.md` |
| `apps/cli` | `ragson-cli` | `ragson_cli` | The `ragson` CLI (`setup`, `providers`, `infrastructure`) and the MCP server (`ragson mcp`). It reaches the server only over HTTP (its own `.importlinter`) and keeps its own `uv.lock`, because `fastmcp` needs a newer `python-dotenv` than `ragson-sdk[all]` pins |
| `apps/site` | `site` | — | Astro + Starlight public site: the landing page at `/` and the documentation in `src/content/docs/` (Starlight; `running-locally/` holds the admin account and the upgrade notes), static files; see `apps/site/README.md`. Its icons follow `ICONS.md` and its vendor marks come from `apps/console/public/logos` |

**Every change in `apps/console` must follow @apps/console/project-architecture.md** (layers, feature folders, backend connection, rules, and the change checklist). Check a change against it before calling it done. If a change needs to break a rule, update that document in the same change and explain why.

`ragson_sdk` families: `core`, `tracing`, `knowledge`, `chunks`, `chunking`, `language_models`, `prompts`, `embeddings`, `embedding_batches`, `decisions`, `vector_stores`, `graph_stores`, `entity_graphs`, `lexical_stores`, `conversion`, `retrieval`, `reranking`, `strategies`, `evaluation`, `ingestion`, `integrations/<vendor>` (`chroma`, `qdrant`, `pgvector`, `pinecone`, `weaviate`, `neo4j`, `sqlite_fts5`, `litellm`, `sentence_transformers`, `lettucedetect`, `pydantic_ai`, `chatgpt_plan`).

`ragson_server` layers, top to bottom: `main` → `api` → `composition` → `application` → `agents` → `infrastructure` → `config`. A layer imports only the layers below it.

Tests live next to their package: `packages/sdk/tests` (never import `ragson_server`), `apps/server/tests` and `apps/cli/tests`. `TESTS.md` holds the rules of every test: each file names the defects that it catches, and a test uses the real stores and WireMock, never a mock or a fake.

## Dependency rules (enforced by `uv run lint-imports`)

- `ragson_sdk` never imports `ragson_server`.
- SDK families never import `ragson_sdk.integrations`; integrations import families, never the reverse.
- Vendor SDKs (`chromadb`, `qdrant_client`, `pinecone`, `weaviate`, `neo4j`, `litellm`, `sentence_transformers`, `lettucedetect`, `pydantic_ai`, …) are imported only inside their `ragson_sdk/integrations/<vendor>/` package. The one exception is `pydantic_ai` in `ragson_server/agents`, which builds agents on it.
- `ragson_server` layers follow the order above.

## Family contract pattern

Every family has:

- `base.py`: the ABC only.
- `schemas.py`: frozen pydantic DTOs (`FrozenModel`), the `<Family>Name` StrEnum, and configs.
- `errors.py`: the family's error hierarchy, rooted at `RagSdkError`.
- One file per implementation, grouped in the family's role folder (`chunkers/`, `retrievers/`, `rerankers/`, `evaluators/`, `rag_strategies/`, `metrics/`); shared helpers stay at the family root.

Rules:

- The public operation is a `@final` coroutine on the base. It takes one frozen request DTO and returns one frozen result DTO. An operation that does no I/O and no model call (token counts, fusion, prompts) stays sync.
- Implementations override only `_`-prefixed `@abstractmethod` hooks, always marked `@override`.
- Every implementation declares `name: ClassVar[<Family>Name]`.
- Constructors are keyword-only. Tuning lives in a frozen `*Config`.
- Tracing is injected through `Component(tracing=...)`; the base opens the span, so hooks never trace.
- Clients that own a connection extend `ManagedClient`: `connect` / `is_reachable` / `server_version` / `close` are final; implement `_connect` / `_ping` / `_server_version` / `_close`; declare `vendor_errors` and `operation_error`. A constructor does no I/O: the owner awaits `connect()` once before the first use.
- Long operations report progress through a keyword-only `progress: ProgressListener` (`ragson_sdk/core/progress.py`): `BundleComposer.compose` and `IngestionPipeline.ingest`. It is the one exception to "one request DTO", because a callback isn't request data. Step names (`segmenting`, `cataloguing`, `chunking`, `embedding`, …) are a wire contract with `apps/console` (`features/knowledge-bases/model/progress-steps.ts`).

Canonical example:

```python
class Retriever(Component):
    family: ClassVar[str] = "retrieval"
    name: ClassVar[RetrieverName]

    @final
    async def retrieve(self, request: RetrievalRequest) -> RetrievalResult:
        with self._tracing.span(SpanRequest(name=self.span_name(self.name))) as observation:
            ranking = await self._retrieve(request)
            ...  # base orders candidates, enforces [0, 1] scores, cuts to top_k, records usage

    @abstractmethod
    async def _retrieve(self, request: RetrievalRequest) -> Ranking: ...
```

## Concurrency

The SDK and the server run on coroutines. Network I/O is always awaited on an async client; a thread is only for work that has no async form.

- Blocking work goes through `run_blocking(pool, function, ...)` in `ragson_sdk/core/blocking.py`, never `asyncio.to_thread`. Pools: `LOCAL_MODEL` (one thread: the device lock serializes local models anyway), `FILES_AND_CPU` (4: parsing, hashing, reports, imports of heavy SDKs), `SYNC_STORE` (8: stores whose SDK has no async client) and `LONG_JOB` (2: work of seconds or minutes, such as a document conversion, so it never delays a sign-in or a checkpoint). The exceptions are a model download, which can take hours, and the import warm-up at boot.
- CPU work of more than a few milliseconds leaves the event loop the same way, because one slow call stops every request.
- A cancel ends an `await`, not a thread. Work that must not stop halfway (an index write, a publish, a swap of the default index) runs in `finish_before_cancel` (`ragson_sdk/core/cancellation.py`). A stop request is an `asyncio.Event` that the long operation reads between its steps; an ingestion stops between two batches. A stopped update leaves its index without a manifest until the next ingest completes it, and a stopped rebuild leaves the old index as it was.
- Use `return await` inside `with` and `try`, so the span and the error handler cover the call. Run several calls at once with `fan_out`.
- Never put `lru_cache` on a coroutine function, or on a function that returns a leased client.
- Store and app database clients are shared and leased (`ragson_server/application/connections/client_leases.py`). A request gets its `ClientLeases` from `get_client_leases`; a job that outlives its request takes `leases.fork()` and releases it when it ends. An edited connection retires its client, which closes after its last holder. Hold the lease directly after the cache returns, with no `await` between.
- A service that reads the active app database on demand takes an `AppDatabaseOpener`, so it never keeps a client of a database that is no longer active.
- Check and reserve with no `await` between them (`JobRegistry.reserved`, `KnowledgeBaseDraftRegistry.reserved`, `IndexBuildRegistry.track`), or two requests pass the same check.
- One attempt of a paid call is one request. `call_with_retries` owns the retries and waits as long as the provider asks (`Retry-After`), so the inner retries of LiteLLM and of the OpenAI client stay off (`DEFAULT_MAX_RETRIES=0`, and `max_retries=0` on each file and batch call). `ChatGPTPlanLanguageModel` keeps its own loop with the same waits, because it renews a rejected token once and never repeats a call whose stream opened.
- The parallel limits of an experiment are its run slots (`max_concurrent_runs`) and the gate of each provider connection (`ConnectionGates`). No pool limits API models.
- An index build sends its embedding requests ahead (`ingestion/embedding_window.py`) and writes them in order. Each request holds the gate of its connection (`get_embedding_request_gates`, `EMBEDDING_MAX_CONCURRENT_REQUESTS`). The experiments have other gates, because a local embedding model needs another limit than a chat model. After a failure or a stop it sends nothing new, and it still writes the vectors that are paid.
- Vectors never pass through the OpenAI client as lists of floats, because it inspects each float in Python, and LiteLLM writes some answers back to JSON for its log (`_vector_transport`). A provider whose documentation offers base64 is in `BASE64_ARGUMENTS_BY_ROUTE`. Together AI, Fireworks AI and a custom server behind the OpenAI API get a plain request on LiteLLM's `hosted_vllm` route. A new embedding provider joins one of the two when LiteLLM calls it through the OpenAI client.

`prompts` is the one non-`Component` family besides `tracing`: a `Prompt` is a stateless renderer of a frozen request DTO into two messages. `instruction(request)` is the system message and never holds a per-call value (a count, a limit, the question), so providers can cache it as a shared prefix; `data(request)` is the user message with every per-call value, led by a `Today's date: …` line only when the prompt sets `shows_date` (answers, the evidence judge, testset generation). `version(request)` is a hash of the instruction. Concrete prompts live co-located with their consumer family (e.g. `reranking/prompts.py`). Every LLM call sends `prompt.completion_request(request)` (pydantic_ai agents take the instruction as `instructions` and the data as the run prompt), so `CompletionRequest.prompt_name` and `prompt_version` reach traces, `RAGResult.prompt_versions` and each experiment `Contender.prompt_versions`. The prompts that write the final answer (generate, cite first, navigate, forced) share `ANSWER_CONTRACT` and `REFUSAL_SENTENCE` from `answering/contract.py`, so contenders differ by retrieval, not by answer rules. `ModelUsage.cached_prompt_tokens` counts the prompt tokens a provider read from its cache; LiteLLM's `response_cost` already prices them at the cached rate. A price that the user typed on the connection wins over LiteLLM's (`completion_cost_usd`): `ModelPrice` holds the input, output, cache read and cache write rates, a missing cache rate uses the input rate, and a missing rate that a call needs leaves the cost to LiteLLM, else unknown, never 0.

## Agents

- Agents live in `ragson_server/agents/<agent_name>/`, one folder per agent. Layer order: `application` → `agents` → `infrastructure`. Agents never import `application`, `api` or `composition`; application resolves models, loads data and passes them in.
- Anatomy:
  - `schemas.py`: frozen output and input models.
  - `prompts.py`: `ragson_sdk.prompts.base.Prompt` subclasses, one per `PromptName`.
  - `agents.py`: functions that build a fresh `pydantic_ai.Agent` per run.
  - `tools.py`: the deps dataclass and the tool functions, which read only deps.
  - `errors.py`: the agent's errors. Pydantic AI's `AgentRunError` is translated here, so application never imports `pydantic_ai`.
  - One entry module (`pipeline.py` or `planner.py`) that application calls.
  - Pure helpers next to them, each with a test.
- Models: an agent's model is always `LanguageModelAgentModel(language_model=..., prompt_name=...)` from `ragson_sdk.integrations.pydantic_ai`, wrapping a `LanguageModel` that application resolved through `ProviderSelectionResolver` and `ProviderFactory`. There is one LLM configuration for single calls and agents. Never construct `pydantic_ai` providers or read credentials. Use one adapter per agent run, never shared between concurrent runs.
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
- `ConceptFilter` (on `RAGQuery`, `RetrievalRequest`, `VectorQueryRequest`) restricts retrieval by concept type, tags, status, trust tier and root folder (the first folder of `concept_path`; any-of within a field, all fields combined), and can exclude chunks whose `stale_after` has passed at query time. Vector stores filter natively before `top_k`; the `Retriever` base drops anything outside the filter, so every retriever honours it. Stores keep these attributes as flat record fields (`vector_stores/records.py`); Chroma stores each tag as a `tag:<name>` boolean key because servers before 1.5 reject list metadata. Every tool of the `just_grep` strategy obeys the filter through `visible_concepts` (`strategies/agent_tools/visible_concepts.py`): a table is visible when its file is, and the SQL of `query_table` cannot join a hidden one.
- Trace step names (`retrieve.vector`, `fuse.reciprocal_rank_fusion`, `rerank.cross_encoder`, …) and span names (`<family>.<operation>`) name the stages in traces. The latency component names in `RAGResult.latency_breakdown` (`query_embedding`, `vector_search`, `answer_generation`, …) are a wire contract with `apps/console` (`features/experiments/model/stage-latency.ts`), which groups them into the stages of the Latency by stage chart.
- RAG strategies declare the components they need as `requirements: ClassVar[frozenset[StrategyRequirement]]`. The server derives availability from those declarations everywhere: the factory refuses to build a strategy whose requirements are unmet (`StrategyUnavailableError`), and the strategy catalog endpoint marks it unavailable. The SDK names unmet requirements by code; the server words them in `REQUIREMENT_UNAVAILABLE_REASONS` (`ragson_server/application/strategies/unavailable_reasons.py`, with the other console sentences) and passes them to `strategy_catalog`. A rerank requirement is met by a rerank model or a decision model, and an experiment checks each contender against its own components, the reranker its parameters choose included (`ensure_strategy_available`).
- A strategy that searches no index declares `uses_index = False` (`just_grep`). It reads the converted files of the knowledge base as they are now, so an experiment and `/rag/execute` check those files and not an index (`ensure_knowledge_base_files_ready`: 404 for an unknown knowledge base, 409 for a file with no parse). The catalog sends `uses_index`, and `apps/console` hides the index of such a contender by that field, never by the strategy name.
- Query enrichment (`ragson_sdk.query_enrichment`) changes only what retrieval searches. A contender's `query_enrichment` turns techniques on, and `QueryEnrichmentChain` runs them in `ENRICHMENT_ORDER` (routing, rewriting, decomposition, expansion, hypothetical answer). `EnrichedRetriever` wraps the retriever of every architecture except just grep, which supports only rewriting (`supported_enrichments`), and fuses the lists of the plan with the contender's own rank fusion. A contender in tool mode (`context_delivery` is `search_tool`) searches the keywords of its answer model unenriched, so it pays no enrichment per search. Rerank, the answer and the judge keep the original question, so `RAGResult.query` is never enriched; `RAGResult.enrichment` holds the search queries and folders. LLM techniques use the `enrichment_llm` role, which falls back to `llm`; routing uses the `routing_decision` role, which falls back to `decision`, and asks it about the root folders of the knowledge base. An enrichment failure fails the run. `GET /rag/query-enrichment` lists the techniques, and the trace step names `enrich.<technique>` and the latency component `query_enrichment` are wire contracts with `apps/console`.
- `MetricValue` carries a `reason` (deterministic template from the metric's evidence); `AnswerEvaluation.metric_reasons` surfaces them per answer.
- An `Experiment` (named evaluation) is a list of **contenders** run over the same testset cases. Each `Contender` has its own `contender_id`, strategy, `index_id`, `vector_store_connection_id` (the vector store that holds its index; none means the active one), `parameters` and effective `provider_selections` (the experiment's shared `provider_selections` merged role by role with the contender's overrides), so one strategy can appear twice with one value changed. The `decision` role (the correctness judge) is chosen only in the shared selections, so every contender is judged by the same model. Routing and the decision reranker run on their own roles, `routing_decision` and `rerank_decision` (decision capability, both falling back to `decision`), so a contender may pick a cheaper or stronger model for either stage without changing the judge. The experiment persists its contenders, shared selections, `execution_tuning`, `baseline_contender_id` and full results via the `ExperimentStore`, and is addressable/comparable by `experiment_id`. Scorecards are one per contender (`StrategyScorecard.contender_id`). The word "experiment" never refers to a single run — a run is a `StrategyRun`, and it names its contender.
- The judge is an `AnswerJudge`: one decision call per answer asks correctness, completeness, faithfulness to the retrieved passages and relevance (the last two only without a case). Each criterion is its own metric, and `correctness_probability` keeps its name because stored experiments read it. A finished experiment records its judge in `Experiment.judge` (model, prompt version, judged answers, cost), and `POST /experiments/{id}/rescore` evaluates its stored answers again; the stored payload changes only when every answer was evaluated and judged. Never remove or rename a metric literal: stored experiments validate their keys against them. `make check-judge` measures the judge against `ragson_server/judge_check/golden_set.json` with the real decision model, so it stays out of `make check`.
- `POST /experiments/{id}/cancel` stops a running experiment or re-score and answers after it settled. A cancelled experiment keeps its finished answers, marks the others `cancelled` and has no scorecards and no winner, because its contenders answered different questions; a re-score computes them. A cancelled re-score keeps the previous status and scores. A server stop cancels the same tasks, but the experiment reads as `failed` (`JobRegistry.is_cancel_requested`).
- An account that pauses (`ProviderAccountPausedError`: a plan limit, an expired sign-in, a refused account, or a sign-in that OpenAI can not renew for now) stops the whole experiment, because each later answer would fail too and a failed run counts as a wrong answer. The experiment settles as `cancelled` with its `stopped_reason` and its judge. `POST /experiments/{id}/resume` runs only the missing answers of a stopped or a cancelled experiment, with its stored setup; failed runs do not run again. It refuses with 409 when a model or the judge is not the recorded one, and it reads the index as it is now, because an experiment does not record the version of its index.
- `Experiment.scoring` (`ScoringSwitches`) turns the paid scoring off: `judge`, `context_similarity` and `hallucination_check`, all on by default, so an older experiment reads as all on. A switch that is off skips its calls, and its metrics are absent, never zero. With the judge off, the winner is decided by the share of answers that pass every check that ran. A re-score can change the switches.
- The text of each judge criterion (`JudgePrompt`) is editable: `GET /evaluators/judge`, `PUT` and `DELETE /evaluators/judge/{criterion}` (delete restores the default), stored in `judge_prompts`. The criteria, their metrics and the input of the judge are fixed. The prompt version that `Experiment.judge` records is a hash of the text, so an edit shows there.
- A chunk is found by one text and can be answered from another. `Chunk.parent` (`ParentPassage`, written by the `parent_child` and `sentence_window` chunkers) is the larger passage that replaces the text of a match after the ranking, so rerank scores the small chunk and the model reads the parent. Two matches of one parent become one passage (audit reason `same_parent`), and `signals.matched_text` keeps the small chunk. `Chunk.context` is searched and read by each reranker (the cross-encoder, the provider reranker, the decision reranker and the evidence judge); the answer prompt and the answer judge never read it. Embeddings, the lexical stores and rerank read `Chunk.search_text` (the context, then the text); answers and citations read `text`.
- `ChunkingParameters.chunk_context` is `none`, `contextual` or `late`. Contextual writes a context for each chunk with the `chunk_context_llm` role, which falls back to `llm`; `ChunkContextWriter` caches each one in `chunk_contexts`, so a rebuild pays only for changed chunks, and a document of one chunk makes no call. Late embeds each passage inside its document (`EmbeddingModel.embed_passages`) and works only with a model whose `supports_late_chunking` is true; the server refuses the others before the build. Both modes are part of the index name.
- `passage_diversity` (0 is off) reorders the passages with maximal marginal relevance before the cut to `top_k`, with the vectors the store already holds (`VectorStore.vectors_of`), so it embeds nothing. Simple, hybrid BM25 and knowledge graph then retrieve a larger pool (`passage_pool`, at most 100), as they do for an index with parents.
- Index builds embed through the provider Batch API when the embedding provider type has `supports_embedding_batches` (OpenAI, Azure OpenAI, OpenRouter), `EMBEDDING_BATCHES_ENABLED` is on and the build has at least `EMBEDDING_BATCH_MIN_CHUNKS` chunks. `IngestionPipeline.wait_for_provider_batch` chunks, submits and waits outside the knowledge base lock and leaves the live index in place; the `ingest` that follows takes the lock, reads the finished batch from its checkpoint page by page (`EmbeddingBatchClient.outcome_pages`), writes each page before it reads the next, and embeds every chunk the batch did not return with the synchronous API. Queries, previews, bootstrap and Add documents stay synchronous. The pending build and its `EmbeddingBatchCheckpoint` live in the app database (`pending_index_builds`, `embedding_batch_checkpoints`), so a restart resumes the build and polls the paid batch instead of submitting a new one; a resume whose connection or knowledge base is gone forgets the row, and a transient failure keeps it for the next boot. A transient poll error keeps the batch open; a batch submit is never retried, because a retry after a lost response can pay twice. The progress step `embedding_batch` is a wire contract with `apps/console` (`features/knowledge-bases/model/progress-steps.ts`).
- A vector store can stop at any time (a stopped container). `VectorStoreTargets.every_target` trusts a saved connection status for 15 s (`STATUS_TRUSTED_FOR`); after that it pings the store and saves the answer, so a stopped store drops out of every listing of knowledge bases and indexes, shows as failing on Storage, and comes back once it answers. The startup sync never builds a default index for a knowledge base whose default it cannot read in another store, or while a vector store does not answer and it finds no default (`unreachable_connection_ids`); the next start syncs it.
- A knowledge base has one default index, in any vector store and with any embedding model: one of its `default`-id collections, whose store and model the `default_indexes` table records (`application/indexes/defaults.py`; without a record, the ready one of the Embedding role model in the active store, else the latest ready one). The role model and the active store are starting values, never filters: `KnowledgeBaseInfo`, `IndexInfo.is_default`, `/rag/execute`, a contender on `default` and `/ingest` without an embedding all use that index, its model and its store; its embedding connection is the role default when it serves the provider type of the model, else the first embedding connection of that type. Make default promotes any ready index inside its own store into the default collection of its model and records it; the boot never re-embeds a knowledge base whose default index uses another model or store.
- Each knowledge base, embedding model and index id has its own collection, with a name of at most 63 characters (`vector_stores/naming.py`). A knowledge base id of more than 28 characters cuts the model digest, so the index digest then covers the whole name. Never change the name of an existing collection without a move on boot, as `knowledge_bases/collection_name_migration.py` does.
- A rebuild of a complete index writes into a staging collection (`staging_collection_name_for`), copies it over the live one and deletes it, so a provider failure or a stop keeps the old index. The provider batches stay saved under the live name. One limit remains: a vector store that fails during the last copy can still lose the index. That copy makes no provider call and takes seconds.
- `IndexOptions` (`ragson_sdk/ingestion/index_options.py`) holds the options of an index beside its chunking: `parser`, `parser_model`, `embedding_dimensions` and `quantization`. An option that is not at its default is part of the index id (`-parser-…`, `-dim-512`, `-int8`) and of the source fingerprint, so an older index keeps its id. `GET /knowledge-bases/index-options` lists the choices that work.
- A shorter vector is the first components of a Matryoshka vector scaled back to a norm of 1 (`embeddings/shortening.py`), and the question vector is cut the same way. Only the models of `infrastructure/catalogs/embedding_dimensions.py` offer sizes.
- `QUANTIZATION_SUPPORT` (`vector_stores/quantization.py`) says which store holds int8 or binary vectors, and who controls the rescore. `selectable` lets a contender turn `rescore_quantized` off; `always` means that the store rescores every search, and the server refuses the switch with 409. A search reads `RESCORE_OVERSAMPLING` times the candidates and orders them with the full vectors.
- A document parser (`conversion`, `integrations/<vendor>`) reads a scan or a complex page: Docling Serve, a vision model, Mistral OCR, LlamaParse or Azure Document Intelligence. `DocumentParses` (`application/document_parses/`) keeps one parse of each file for each parser and model, so a second index with the same parser pays nothing. A paid parser shows its pages before the click (`/parse-size`, `/file-pages`).
- An entity graph is an optional build on one ready index (`ragson_sdk.entity_graphs`, `application/entity_graphs/`), never an index option: it changes no chunk and no vector. Each chunk needs an extraction (two calls of the `entity_extraction_llm` role, which falls back to `llm`, or the work of a coding agent through MCP). Both write the same `entity_extractions` table, by a hash of the title, the heading and the text, so no chunk is paid twice. The build embeds the names and the facts in two collections with their own prefixes, joins similar names and writes the graph; `entity_graphs` records the version of the index that it read. An ingest that changes the index makes the graph `out_of_date`. Make default copies the graph, and a deleted index or knowledge base deletes it. One knowledge base builds one graph at a time.
- The `entity_graph` strategy needs the ready graph of the index of its contender; `ensure_entity_graph_ready` refuses the others with 409 before the run. Its trace steps (`entity_graph.link_facts`, `entity_graph.filter_facts`, `entity_graph.rank`), its latency components (`fact_search`, `fact_filter`, `graph_ranking`) and the build steps (`extracting_facts`, `embedding_facts`, `connecting_names`, `writing_graph`) are wire contracts with `apps/console`. The fact filter uses the `enrichment_llm` role and runs once for each search query.
- A ChatGPT subscription (`chatgpt_plan`) is a provider whose secrets OpenAI issues: `signs_in_with_browser` marks it, no form creates it, and it serves only the `llm` capability. `ChatGPTSignIn` starts at a loopback console and OpenAI returns the browser to `http://127.0.0.1:<console port>/auth/callback`, which Caddy and Vite send to `/providers/chatgpt-plan/callback`. That route takes no session; its one-time state proves it. `ChatGPTSessions` owns the tokens: OpenAI ends a session whose refresh token is used twice, so one lock for each connection covers each renewal, each sign-in again and the revoke, and a renewal runs in `finish_before_cancel`. `replace_secrets` keeps the revision of the connection, so a renewal evicts no cached model. The cost of a plan call is the API price of its tokens, marked `cost_is_estimated`. Never write a token, a code or a sign-in address to the log.
- A subscription is a provider type with a `subscription` (`SubscriptionPlan`) in the provider catalog: its name, its usage page, its usage rule and its own limit of parallel runs (`max_concurrent_runs`, read by `own_run_limit` for the `ConnectionGates`). OpenCode Go (`opencode_go`) and Ollama Cloud (`ollama_cloud`) need only an API key, and `SubscriptionProviderAdapter` adds the rest: the fixed address, `User-Agent: ragson/<version>` and the `SubscriptionCallRules` of the plan. Never send the user agent of another client: a false name can close the account of the user. `SubscriptionCallRules` says which errors are a plan limit; such a call raises a `ProviderAccountPausedError`, is never repeated, and pauses an experiment or stops a re-score with its old scores. Every scoring step and every fallback lets that error through. `SubscriptionCatalogCache` reads the public model list of each plan, with the facts of models.dev, only when a connection of that type exists.
- `McpStatus.agent_step` is the saved state of the first onboarding step: `connected` once any MCP client called (the `mcp_clients` table), else `skipped` after `POST /mcp/agent-step/skip` (an `app_settings` row), else `pending`.
- There is no execution history: `/rag/execute` answers one question and, when the tracing runtime records scores (`TracingRuntime.records_scores`), scores its trace in the background, and experiments are the only saved runs. The old `executions` table/collection is no longer read or written, and nothing drops it.

## Adding a new implementation

1. Subclass the family ABC in `ragson_sdk/<family>/<role>s/<name>.py`, or in `ragson_sdk/integrations/<vendor>/` if it needs a vendor SDK.
2. Add the member to `<Family>Name` and set `name`.
3. Implement the hooks with `@override`. Clients also declare `vendor_errors`.
4. New vendor dependency: `uv add --package ragson-sdk --optional <extra> <dependency>`, then add it to the `all` extra.
5. Wire it in the matching server factory (`ragson_server/application/providers/factory.py` or `ragson_server/application/infrastructure/factory.py`), plus the catalog entry in `ragson_server/infrastructure/catalogs/`.
6. New vendor SDK: add it to the forbidden modules of the "vendor SDKs only inside their integration" contract in `.importlinter`.
7. Add a test under the owning package's `tests/`, as `TESTS.md` says; run `make check` and `make test-integration`.

## Where things go

| Kind of code | Location |
|---|---|
| DTO / config / name enum | `<family>/schemas.py` (server: `<domain>/schemas.py`) |
| Domain error | `<family>/errors.py` (server: `<domain>/errors.py`) |
| Port (ABC) | `<family>/base.py` |
| Static catalog (provider / infrastructure / local model types) | `ragson_server/infrastructure/catalogs/*_catalog.py` |
| Runtime tracker (jobs, downloads, index builds, database copy) | `ragson_server/application/<domain>/registry.py` |
| Orchestration / use case | `ragson_server/application/<domain>/service.py` |
| Object construction | `ragson_server/application/<domain>/factory.py`, `ragson_server/composition.py` |
| HTTP request/response models | `ragson_server/api/<area>/schemas.py` |
| Persistence | `ragson_server/infrastructure/app_database/`, `ragson_server/infrastructure/connections/` |

## Commands

```bash
make install            # uv sync + pnpm install
make dev                # dev-server + dev-web in one terminal; Ctrl+C stops both
make dev-server         # uvicorn ragson_server.main:app --reload
make dev-web            # vite dev
make lint               # ruff, ruff format --check, pyright (strict on ragson_sdk), lint-imports
make format
make test-unit          # no container; part of `make check`
make test-integration   # starts the test containers of this checkout, then runs the tests on them
make test-stores STORE=chroma   # the store contracts on one optional store
make test-e2e           # builds the app images and drives the console in Chromium
make bench-experiments  # the speed of an experiment on the real server, as one JSON line
make test-down          # removes the test containers and their data
make check              # lint + test-unit + check-layout + build-web
```

- Ragson runs in Docker: `git clone`, `cp .env.example .env` and `docker compose up` are the whole setup on Windows, macOS and Linux, and users have no other mode. It needs no `make` and no script on the host, so a new setup step goes into `docker-compose.yml` or `docker/`. The app keeps its files in the `ragson_data` volume; only `data/inbox` is a folder of the host. Each release publishes the images that Compose downloads (`publish-images.yml`), and `docker compose up --build` builds them from the code. `make dev` and `make infra-up` are tools to work on the code, so only `CONTRIBUTING.md` and this file name them; the READMEs, the site, the console and the CLI never do.
- Add or remove dependencies only through the CLIs: `uv add --package <ragson-sdk|ragson-server> ...` and `pnpm --filter console add ...`; never by editing `pyproject.toml` or `package.json`.
- If imports of `ragson_sdk` / `ragson_server` fail with `ModuleNotFoundError`, macOS may have hidden the editable-install `.pth` files. The Makefile already exports `PYTHONPATH=packages/sdk/src:apps/server/src`; prefix raw `uv run` commands with it.

## Settings and `.env`

`.env.example` is the one list of everything that the environment can configure, and each user copies it to `.env`. `apps/server/tests/unit/test_env_example.py` and `apps/cli/tests/unit/test_env_example_of_the_cli.py` enforce these rules:

- **Complete.** A new setting, provider, store or parser variable goes into `.env.example` in the same change, and a removed one leaves it. A variable that the code does not read never stays there.
- **Empty.** Every value is empty. A default goes in the comment above the variable (`# Default: 1200`), never in the value, and it must be the default of the code.
- **Empty means not set.** An empty value never replaces a default, never turns on a provider, a store or a parser, and never reaches a library. `Settings` and `AgentSettings` use `env_ignore_empty`, `read_provider_environment` drops empty values, `docker/entrypoint.sh` unsets them, and `docker-compose.yml` reads them with `${VARIABLE:-default}`, never `${VARIABLE-default}`. A connection turns on only when a full set of its `environment_activation_variable_sets` has values. New code that reads the environment follows the same rule.
- **Grouped.** Each variable sits in its numbered group, in the order in which a user needs it: providers, models, stores, parsers, then limits, security and startup. Work on the code comes last. Do not append a variable at the end of the file.

## Data migrations (automatic, on boot)

The migrations that run on boot, with what each one changes and costs, are in `apps/site/src/content/docs/running-locally/upgrading.md`. Update that page when you add or change one.

## Conventions

Follow the global guidelines (`~/.claude/CLAUDE.md`). In short: spell names out (`knowledge_base_id`, never `kb_id` or `rrf_k`); log structured events (`logger.info("event_name", key=value)`); no comments unless they explain a non-obvious why; no `cast`, no `getattr` outside vendor-boundary parsing, no `dict[str, object]` bags, no `except Exception` outside the documented vendor boundaries the experiment run boundary (`_run_and_evaluate` in `application/jobs/service.py`, where one broken run must fail alone instead of cancelling every parallel case) and its re-score twin (`_reevaluate_run`, where the failure becomes the reason the re-score keeps the old scores).

Frontend: follow `DESIGN.md` "Earned containers". Before you call a UI change done, name the role of every frame (fill with radius, stroke, or both) you added; remove any frame that has none, and never put a frame inside a frame except a control or the current selection.

Frontend: follow the button weight ladder in `DESIGN.md` section 7. Every `Button` states its `variant`; use `primary` once per screen, `secondary` once per region, `quiet` for Cancel, Back and Try again, and only `text` or `IconButton` on rows, cards and table rows. Destructive actions go through `ConfirmButton` with `tone="danger"`. Before you call a UI change done, name the rung of every button you added. Every text action and link carries an icon, and every list of records is the official `DataTable` (`DESIGN.md` section 7).

Frontend: follow the predictability rules in `DESIGN.md` section 8: one name, one format and one place per thing on every screen; contenders and records by name, never by number; one verdict per screen; coral only for failures; paid work shows its size first. Before you call a UI change done, check each label, number, action and colour you added against them.

Frontend: follow the navigation levels in `DESIGN.md` section 6. The sidebar opens a section (level 1); a detail, an editor or a chooser with its own actions is a child route of that section with a `BackLink` (level 2); a drawer or a dialog does one short task (level 3) and never opens another drawer or dialog. The primary action of a section screen always opens a level 2 screen, never a drawer or a dialog. Before you call a UI change done, name the level of every screen, drawer and dialog you added.

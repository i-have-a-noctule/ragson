# Workflow Integration Implementation

## Overview

This module replaces the env-singleton wiring and the `EmbeddingOption` with per-request provider selections across RAG execution, batch, evaluation, ingestion, indexes and chunking preview. It also records provenance and cost, and guards embedding dimensions.

## Files to Modify/Create

### Request & result schemas
- `domain/strategies/schemas.py:426-434` `RAGQuery`: replace `embedding: EmbeddingOption | None = None` with `providers: ProviderSelections = Field(default_factory=ProviderSelections)`.
- `application/jobs/schemas.py:56-64` `BatchRequest` and `:88-107` `EvaluationRequest`: make the same replacement.
- `application/jobs/schemas.py` `BatchJob` and `EvaluationJob`: add `providers_used: list[RoleProvenance] = []` (resolved once per job) so the history shows them.
- `api/knowledge_bases/schemas.py:7-9` `IngestRequestBody`, `application/indexes/schemas.py:43-46` `IndexBuildRequest` and `application/ingestion/schemas.py:47-53` `ChunkingPreviewRequest`: change `embedding` to `ProviderSelection | None = None`.

### Composition (`composition.py`)
- Delete `get_embedding_provider` (72-76), `get_chat_provider` (79-85) and `get_judge_provider` (88-94).
- Add these `@lru_cache` singletons:
  - `get_provider_connection_service()`: builds the store, the cipher (`build_secret_cipher(settings.provider_secrets_master_keys)`), the env connections (`discover_environment_connections(read_provider_environment(Path(".env")))`) and `get_local_model_manager()`.
  - `get_provider_factory()`
  - `get_provider_selection_resolver()`
- Re-key the retriever factories (116-145) from `embedding: EmbeddingOption` to `embedding_key: ResolvedRoleKey`, building the embedder with `get_provider_factory().embeddings(embedding_key)`.
- `get_strategy_deps(key: ResolvedProvidersKey, provenance: tuple[RoleProvenance, ...])`: cache on `key` only. Provenance is derived from the key and is not a cache dimension, so keep it outside the cache by computing it from the key inside `ResolvedProviders`. Concretely, expose `ResolvedProviders.key` and `ResolvedProviders.provenance`, cache `_strategy_deps_for_key(key)`, and in a thin wrapper return `dataclasses.replace(deps, providers_used=list(provenance))`.
  ```python
  @lru_cache(maxsize=32)
  def _strategy_deps_for_key(key: ResolvedProvidersKey) -> StrategyDeps:
      factory = get_provider_factory()
      chat_llm = factory.chat(key.llm)
      return StrategyDeps(
          settings=get_settings(),
          chat_llm=chat_llm,
          judge_llm=factory.chat(key.judge_llm),
          embeddings=factory.embeddings(key.embedding),
          vector_store=get_vector_store(),
          graph_store=get_graph_store(),
          vector_retriever=get_vector_retriever(key.embedding),
          bm25_retriever=get_bm25_retriever(key.embedding),
          hybrid_retriever=get_hybrid_retriever(key.embedding),
          graph_retriever=get_graph_retriever(key.embedding),
          reranker=factory.reranker(key.rerank) if key.rerank else LLMListwiseReranker(chat_llm),
          evidence_judge_reranker=EvidenceJudgeReranker(factory.chat(key.judge_llm)),
          knowledge_base_loader=...,
          tracing=get_tracing(),
      )


  def get_strategy_deps(resolved: ResolvedProviders) -> StrategyDeps:
      return replace(_strategy_deps_for_key(resolved.key), providers_used=list(resolved.provenance))
  ```
- Rewrite `get_correctness_judge()` (174-179) as `get_correctness_judge(decision_key: ResolvedRoleKey | None) -> CorrectnessJudge | None`. It returns `None` when the key is `None`, and otherwise `DecisionCorrectnessJudge(get_provider_factory().decision_model(decision_key))`.
- `get_evaluation_deps(resolved: ResolvedProviders)`: same caching pattern, keyed on `(key.embedding, key.decision)`.
- `get_ingestion_pipeline(embedding_key: ResolvedRoleKey)`, at 198-207.
- `lifespan` (229-255), in this order:
  1. `configure_litellm_runtime()`
  2. the existing logging and tracing setup
  3. `app.state.local_model_downloads = LocalModelDownloadRegistry()`
  4. `get_local_model_manager().adopt_existing_cache()`
  5. `rotated = get_provider_connection_service().rotate_secrets()`, then `logger.info("provider_secrets_rotated", count=rotated)` when `rotated` is above 0
  6. bootstrap

  For bootstrap, resolve the default embedding with `resolver.resolve_embedding(None)`. If that raises `MissingProviderRoleError`, `UnknownProviderConnectionError` or `LocalModelNotDownloadedError`, log `bootstrap_skipped_no_embedding_provider` and skip bootstrap; do not crash.
- Use `overridden_provider(app, ...)` for the new singletons where the lifespan resolves them, following `composition.py:225-226`.

### API dependencies
- `api/dependencies.py`:
  - Add `resolve_providers_or_http(selections: ProviderSelections, resolver) -> ResolvedProviders`, which maps errors this way:
    - `MissingProviderRoleError` → 422 `"no provider configured for role '<role>'; select one or set a default"`
    - `UnknownProviderConnectionError` → 422
    - `CapabilityNotEnabledError` → 422
    - `ProviderSecretsUnavailableError` → 409
    - `LocalModelNotDownloadedError` → 409 `"local model <id> is not downloaded; download it from Providers"`
    - `SecretDecryptionError` → 503
  - Add `resolve_embedding_or_http(selection, resolver) -> ResolvedRoleKey`, with the same mapping.
  - Extend `UPSTREAM_PROVIDER_ERRORS` (18-23) with `RerankRequestError` and `DecisionRequestError`. `ProviderAuthenticationError` is already covered as a subclass.
- `api/rag/dependencies.py:16-35`:
  ```python
  def get_execution_deps(
      query: RAGQuery, resolver=Depends(get_provider_selection_resolver)
  ) -> StrategyDeps:
      return get_strategy_deps(resolve_providers_or_http(query.providers, resolver))
  ```
  Apply the same change to batch and to both evaluation-deps functions.
- `api/evaluations/dependencies.py:11-20`: same.
- `api/knowledge_bases/dependencies.py:18-40`:
  - The ingest, index-build and preview routes use `resolve_embedding_or_http(body.embedding, resolver)`.
  - `requested_embedding_model_name` changes signature to the query params `embedding_connection_id: str | None = None, embedding_model: str | None = None`. Both must be provided or both omitted; anything else returns 422. It returns `key.model`, which is the bare id, the same value as `EmbeddingProvider.model_name`.
- `api/knowledge_bases/router.py`: map `LocalModelNotDownloadedError` to 409 alongside the existing mappings (53-147).
- `api/rag/router.py:61-68`: unchanged apart from the new members of `UPSTREAM_PROVIDER_ERRORS`. Add `EmbeddingDimensionMismatchError` → 409.

### Domain/application changes
- `domain/strategies/base.py:29-48` `StrategyDeps`: rename `llm_reranker` to `reranker` and add `providers_used: list[RoleProvenance] = field(default_factory=list)`.
- `domain/strategies/base.py:189` `finalize`: add `providers_used=self.deps.providers_used`. `token_usage` already carries the cost (module 02).
- `domain/strategies/hybrid_bm25_rerank.py:27`: `self.deps.reranker.rerank(...)`.
- `application/execution.py:25`: the trace metadata gets `providers=[p.model_dump() for p in deps.providers_used]` in addition to `chat_model`.
- `application/jobs/service.py:65-89` `_execute_run`: the rebuilt `RAGQuery` passes `providers=request.providers`. The deps are already resolved once per job by the route, so do not resolve again per run.
- `application/jobs/service.py:307`: `correctness_judge_configured = evaluation_deps.correctness_judge is not None` (unchanged semantics).
- `infrastructure/tracing/attributes.py:9-26`: replace `embedding.value` with `embedding_model` (bare id), and add tags `llm_provider:<type>` and `embedding_provider:<type>`.

### Embedding identity guard
- `infrastructure/stores/metadata.py:39-47` `ingestion_collection_metadata(...)`: add `embedding_provider_type: str` and `embedding_dimensions: int`.
- `application/ingestion/pipeline.py`:
  - `IngestionPipeline.__init__` takes `embedding_provider_type: str`. Pass it from composition through the resolved provenance; the connection's `provider_type` comes from `get_provider_connection_service().get_connection(key.connection_id).provider_type`.
  - In `_embed_and_upsert` (249-260), record `len(vectors[0])` as the dimension and write it to the metadata at 270-273.
  - `_guard_embedding_model_change` (227-238): also raise `EmbeddingModelMismatchError` when the stored `embedding_dimensions` differ from the new ones. The `rebuild` flag still overrides.
- `domain/retrieval/vector_retriever.py:40-46`: after `embed_query`, read the collection metadata (through the existing vector store `collection_info`/metadata accessor; reuse whatever `application/indexes/service.py:135-161` uses). If `embedding_dimensions` is present and differs from `len(vector)`, raise `EmbeddingDimensionMismatchError(collection, expected, actual)`. Define the error in `domain/retrieval/errors.py`, creating the file if missing.

### Removals
- `infrastructure/llm/registry.py`: delete it (`EMBEDDING_FACTORIES`, `resolve_embedding_option`, `embedding_model_name_for`, `available_embeddings`).
- `domain/core/schemas.py`: remove `EmbeddingOption` (module 02).
- Run `grep -rn "EmbeddingOption\|resolve_embedding_option\|get_chat_provider\|get_judge_provider\|get_embedding_provider\|llm_reranker\|openrouter_chat\|openrouter_embeddings\|openrouter_connection\|jev_correctness_judge\|jev_model\|default_embedding" --include=*.py .`. It must return nothing outside `tests/`. Test updates are out of scope for this plan.

## Dependencies

Modules 02 to 07.

## Integration Notes

- **Contract for the frontend:**
  - `BatchRequest.providers: ProviderSelections`, where every role is optional.
  - `IndexBuildRequest.embedding` and `ChunkingPreviewRequest.embedding` are `ProviderSelection | null`.
  - The list, status, delete and index endpoints take the `embedding_connection_id` and `embedding_model` query params.
  - `RAGResult` gains `providers_used` and `token_usage.cost_usd`.
- **Behavior parity:** with only `OPENROUTER_API_KEY` set and no UI config, the defaults resolve to `env:openrouter` with `CHAT_MODEL`, `JUDGE_MODEL` and `EMBEDDING_MODEL`. The embedding `model_name` is `openai/text-embedding-3-small`, so the collection names are unchanged. Rerank falls back to llm-listwise on chat, exactly as today. The decision role resolves to `env:openrouter` with `typesafe/jev-1.14`, so the Jev judge still runs.

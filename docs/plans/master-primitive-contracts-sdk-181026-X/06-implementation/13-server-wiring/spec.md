# Server Wiring Implementation (factories & composition root)

## Overview

Rebuild the server's construction layer around the new ABCs: one generic client cache shared by both factories, typed per-kind/per-capability factory methods (no `cast`, no unions), a `StrategyFactory` that builds a strategy per query, and a composition root whose getters return ABC types only. After this module every import-linter contract passes and pyright reports zero errors for both packages.

## Files to Modify/Create

- `rag_server/application/connections/client_cache.py` (new) — `ClientCache[KeyT, ClientT]`.
- `rag_server/application/providers/factory.py` — rewrite (`ProviderFactory`).
- `rag_server/application/providers/connection_testing.py` — probes per capability without the adapter union.
- `rag_server/application/infrastructure/factory.py` — rewrite (`InfrastructureFactory`).
- `rag_server/application/infrastructure/connection_testing.py` — `ManagedClient` probe.
- `rag_server/application/strategies/__init__.py`, `factory.py`, `schemas.py` (new) — `StrategyFactory`, `StrategyComponents`.
- `rag_server/application/evaluation/factory.py` — from module 09.
- `rag_server/composition.py` — rewrite getters.
- `rag_server/api/rag/{router,dependencies}.py`, `api/evaluations/{router,dependencies}.py`, `api/knowledge_bases/dependencies.py`, `api/health.py`, `api/dependencies.py` — consume the new getters.
- `rag_server/application/jobs/service.py`, `post_execution.py` — take `StrategyFactory` + `StrategyComponents` / `AnswerEvaluator` instead of `StrategyDeps`/`EvaluationDeps`.
- `rag_server/config.py` — add `litellm_runtime_config(settings) -> LiteLLMRuntimeConfig`; `prepare_model_gateway_environment` moves its env mutation into `rag_sdk.integrations.litellm.runtime.configure_litellm_runtime(config)` (memory: proxy bypass for localhost).
- `rag_server/main.py` — global exception handler imports `InfrastructureUnavailableError` from `rag_server.application.infrastructure.errors` (moved there in this module; it is an application-level availability error).
- Tests: `tests/conftest.py:563-665` harness builds components with fakes and the real SDK classes; `app.dependency_overrides` keys renamed to the new getters.

## Implementation Guidelines

### `ClientCache`

```python
class ClientCache(Generic[KeyT, ClientT]):
    def __init__(self, *, maximum_entries: int, retire: Callable[[ClientT], None] | None = None) -> None: ...

    def get_or_build(self, key: KeyT, build: Callable[[], ClientT]) -> ClientT: ...   # double-checked locking per key (port of both factories' _get_or_build)
    def evict(self, should_evict: Callable[[KeyT], bool]) -> None: ...
    def clear(self) -> tuple[ClientT, ...]: ...                                     # returns evicted + retired clients
```

`KeyT` is bound to `ConnectionKey` (module 12). Both factories' duplicated `_cached`, `_build_lock`, `_cache`, `OrderedDict` + lock code (`application/providers/factory.py:107-151`, `application/infrastructure/factory.py:250-276`) are deleted.

### `ProviderFactory`

```python
class ProviderFactory:
    def __init__(self, *, connections: ProviderConnectionService, local_models: LocalModelManager, tracing: TracingRuntime, settings: Settings) -> None: ...

    def language_model(self, key: ResolvedRoleKey) -> LanguageModel: ...
    def embedding_model(self, key: ResolvedRoleKey) -> EmbeddingModel: ...
    def reranker(self, key: ResolvedRoleKey) -> Reranker: ...            # via_fallback → LLMListwiseReranker(language_model=self.language_model(key))
    def evidence_judge_reranker(self, key: ResolvedRoleKey) -> Reranker: ...   # EvidenceJudgeReranker(judge_language_model=self.language_model(key))
    def decision_model(self, key: ResolvedRoleKey) -> DecisionModel: ...

    def build_language_model(self, credentials: ConnectionCredentials, model: str, *, tracing: TracingRuntime | None, generation_options: JsonObject | None = None) -> LanguageModel: ...
    def build_embedding_model(self, credentials: ConnectionCredentials, model: str, *, tracing: TracingRuntime | None) -> EmbeddingModel: ...
    def build_reranker(self, credentials: ConnectionCredentials, model: str, *, tracing: TracingRuntime | None) -> Reranker: ...
    def build_decision_model(self, credentials: ConnectionCredentials, model: str, *, tracing: TracingRuntime | None) -> DecisionModel: ...

    def evict_connection(self, connection_id: str) -> None: ...
```

- Four typed `ClientCache` instances (one per capability) replace the single `OrderedDict[AdapterKey, object]` + `cast("AdapterT", ...)`; `AdapterKey` and `LLM_LISTWISE_CAPABILITY_TAG` are deleted (the fallback reranker caches in the reranker cache under a key with `via_fallback=True`).
- `untraced_adapter(...) -> LLMProvider | EmbeddingProvider | Reranker | DecisionModel` is deleted; connection testing calls the matching `build_*` with `tracing=None`.
- Constructors called with keyword arguments only (module 03/07 signatures): e.g. `LiteLLMLanguageModel(call_arguments=..., display_model_name=model, max_attempts=self._settings.provider_max_attempts, generation_options=..., tracing=tracing)`, `SentenceTransformersEmbeddingModel(model_name=model, batch_size=self._settings.embedding_batch_size, query_prompt_name=..., ...)`, `CrossEncoderReranker(model_name=model, tracing=tracing)`.
- Local decision models: `InvalidProviderConfigurationError("local models cannot serve decisions")` keeps its place in `build_decision_model`.

### Provider connection testing

```python
def _probe(factory: ProviderFactory, credentials: ConnectionCredentials, capability: ProviderCapability, model: str) -> None:
    match capability:
        case ProviderCapability.LLM:
            factory.build_language_model(credentials, model, tracing=None, generation_options=PROBE_GENERATION_OPTIONS).complete(CompletionRequest(messages=(ChatMessage.user(PROBE_PROMPT),)))
        case ProviderCapability.EMBEDDING:
            factory.build_embedding_model(credentials, model, tracing=None).embed(EmbeddingRequest(texts=(PROBE_TEXT,), input_type="query"))
        case ProviderCapability.RERANK:
            factory.build_reranker(credentials, model, tracing=None).rerank(RerankRequest(query=PROBE_TEXT, chunks=(PROBE_CHUNK,), top_k=1))
        case ProviderCapability.DECISION:
            factory.build_decision_model(credentials, model, tracing=None).decide(PROBE_DECISION_REQUEST)
        case _:
            assert_never(capability)
```

A rerank probe whose result is `status=FALLBACK` records the check as failed with `result.error` (the failure is state now — the probe must read it). The two `except Exception` in this module (`connection_testing.py:73,160`) narrow to `(RagSdkError, ConnectionManagementError)`.

### `InfrastructureFactory`

```python
class InfrastructureFactory:
    def __init__(self, *, connections: InfrastructureConnectionService, tracing: TracingRuntime) -> None:
        self._vector_stores: ClientCache[ConnectionKey, VectorStore] = ClientCache(maximum_entries=MAXIMUM_CACHED_CLIENTS_PER_KIND, retire=_close_quietly)
        self._app_databases: ClientCache[ConnectionKey, AppDatabase] = ...
        self._graph_stores: ClientCache[ConnectionKey, GraphStore] = ...

    def vector_store(self, key: ConnectionKey) -> VectorStore: ...
    def app_database(self, key: ConnectionKey) -> AppDatabase: ...
    def graph_store(self, key: ConnectionKey | None) -> GraphStore | None: ...
    def build_client(self, credentials: ConnectionCredentials, kind: InfrastructureKind) -> ManagedClient: ...   # was build_untracked
    def evict_connection(self, connection_id: str) -> None: ...
    def close_all(self) -> None: ...
```

- `InfrastructureClient` union, `CLIENT_BUILDERS` untyped dict and the three `cast(...)` calls are deleted. Module-level builders stay typed: `_build_vector_store(credentials, tracing) -> VectorStore`, `_build_app_database(credentials, tracing) -> AppDatabase`, `_build_graph_store(credentials, tracing) -> GraphStore`; `build_client` dispatches with `match kind:` + `assert_never`.
- Lazy integration imports (`# noqa: PLC0415`) stay: they keep optional vendor extras optional at import time — they now import `rag_sdk.integrations.<vendor>.vector_store`.
- `_ensure_supported_version(client: ManagedClient, ...)` unchanged logic.
- `_connect`'s two `except Exception` blocks narrow to `ManagedClientOperationError`: adapter constructors wrap their eager-connect vendor errors (module 04) and every client operation wraps through the `ManagedClient` base, so no raw vendor exception reaches the factory.
- `_close_quietly`'s `except Exception` narrows to `ManagedClientOperationError` (`close()` hooks wrap vendor errors through the base).
- Tests that monkeypatch `CLIENT_BUILDERS` (`tests/test_infrastructure.py:248,458`) monkeypatch `InfrastructureFactory.build_client` instead.

### Strategy factory

```python
# rag_server/application/strategies/schemas.py
@dataclass(frozen=True)
class StrategyComponents:
    language_model: LanguageModel
    judge_language_model: LanguageModel
    embedding_model: EmbeddingModel
    reranker: Reranker
    evidence_judge_reranker: Reranker
    vector_store: VectorStore
    graph_store: GraphStore | None
    provenance: tuple[ProviderProvenance, ...]
```

`StrategyComponents` is a dependency bundle resolved once per request by the composition root (not a data DTO crossing layers, so a frozen dataclass rather than a pydantic model holding live clients).

```python
# rag_server/application/strategies/factory.py
class StrategyFactory:
    def __init__(self, *, lexical_index_cache: LexicalIndexCache, knowledge_base_loader: KnowledgeBaseLoader, knowledge_bases_directory: Path, tracing: TracingRuntime) -> None: ...

    def build(self, query: RAGQuery, components: StrategyComponents) -> RAGStrategy:
        strategy_class = STRATEGY_CLASSES.get(query.strategy)
        if strategy_class is None:
            raise UnknownStrategyError(strategy=query.strategy)
        lacks_required_graph = strategy_class.requires_graph and components.graph_store is None
        if lacks_required_graph:
            raise StrategyUnavailableError(strategy=query.strategy, reason=GRAPH_UNAVAILABLE_REASON)
        parameters = query.parameters
        match query.strategy:
            case "simple":
                return SimpleRAGStrategy(retriever=self._vector_retriever(components), answer_generator=self._answer_generator(components), top_k=parameters.simple.top_k, tracing=self._tracing)
            case "hybrid_bm25":
                ...
            case "hybrid_bm25_rerank":
                ...
            case "evidence_judge":
                ...
            case "knowledge_graph":
                ...
            case "multi_query":
                ...
            case "agentic":
                ...
            case _:
                assert_never(query.strategy)
```

Private builders: `_vector_retriever`, `_hybrid_retriever(components, parameters: HybridRetrievalParameters, candidate_count: int)`, `_graph_retriever`, `_query_expansion_retriever`, `_answer_generator`. Mapping of parameters:

| Strategy | Constructed with |
|---|---|
| `simple` | `VectorRetriever`, `top_k=simple.top_k` |
| `hybrid_bm25` | `HybridRetriever([Vector, BM25(config=p.bm25_config)], HybridRetrievalConfig(rank_fusion_smoothing_constant=p.rank_fusion_smoothing_constant, candidate_count_per_retriever=p.retriever_candidate_count))`, `top_k=p.top_k` |
| `hybrid_bm25_rerank` | hybrid with `candidate_count_per_retriever=p.rerank_candidate_count`; `RerankAndAnswerStrategy` args `reranker=components.reranker`, `candidate_count=p.rerank_candidate_count`, `top_k=p.top_k` |
| `evidence_judge` | hybrid with `p.judge_candidate_count`; `reranker=components.evidence_judge_reranker`, `drop_irrelevant_passages=p.drop_irrelevant_passages` |
| `knowledge_graph` | `GraphRetriever(seed_retriever=Vector, config=p.graph_config, ...)`, `top_k=p.top_k` |
| `multi_query` | `QueryExpansionRetriever(language_model=components.language_model, base_retriever=Vector, config=p.query_expansion_config)`, `top_k=p.top_k` |
| `agentic` | `AgenticRAGStrategy(language_model=..., search_retriever=hybrid(defaults), concept_lookup=ConceptLookup(loader=..., knowledge_bases_directory=...), graph_store=components.graph_store, parameters=p)` |

The hybrid candidate pool today is `retriever_candidate_count` per list and `fused_count` after fusion (`retrieve_hybrid_fused`); with `HybridRetriever`, the per-list count is `candidate_count_per_retriever` and the pool cut is the strategy's `RetrievalRequest.top_k` (`top_k` for `hybrid_bm25`, `candidate_count` for rerank strategies) — identical numbers to today.

### Composition root

Getter changes (all return ABCs; `lru_cache` keys unchanged in spirit):

| Old getter | New getter |
|---|---|
| `get_vector_retriever`, `get_bm25_retriever`, `get_hybrid_retriever`, `get_graph_retriever` | deleted (retrievers are per query, built by `StrategyFactory`) |
| `_strategy_deps_for_key`, `get_strategy_deps` | `_strategy_components_for_key(providers_key, infrastructure_key) -> StrategyComponents` (cached), `get_strategy_components(resolved: ResolvedProviders) -> StrategyComponents` (adds provenance) |
| — | `get_strategy_factory() -> StrategyFactory` (`lru_cache`), `get_lexical_index_cache() -> LexicalIndexCache` (`lru_cache`) |
| `get_knowledge_base_loader() -> OKFBundleLoader` | `-> KnowledgeBaseLoader` returning `OKFKnowledgeBaseLoader(tracing=get_tracing())` |
| `get_hallucination_detector`, `get_correctness_judge`, `_evaluation_deps_for_keys`, `get_evaluation_deps` | `get_answer_evaluator_factory()`, `get_answer_evaluator(resolved) -> AnswerEvaluator` |
| `get_vector_store`, `get_graph_store`, `get_app_database`, `get_execution_history` | unchanged names, ABC return types; `get_execution_history -> ExecutionHistoryStore` |
| `get_ingestion_pipeline` | module 10 version |

`lifespan` calls `configure_litellm_runtime(litellm_runtime_config(settings))`, builds connection services with `discover_environment_connections(domain=..., catalog=..., environment=read_provider_environment())` and `builtin_connections(...)`, and keeps the existing shutdown order (`tracing.shutdown()` once — memory: Langfuse double-shutdown deadlock).

`api/rag/router.py` execute endpoint:

```python
strategy = strategy_factory.build(query, components)
result = execute_query(query, strategy=strategy, provenance=components.provenance, tracing=tracing)
```

`api/health.py`: three per-client functions collapse to one `client_reachability(client: ManagedClient | None) -> bool | None` used for vector store, app database and graph store.

## Dependencies

- Modules 03–12.

## Integration Notes

- End-of-module gate: `uv run pyright` (0 errors), `uv run lint-imports` (all 4 contracts kept), `uv run ruff check` (0 findings; remove `ANN401` from ignores if unused), `uv run pytest` (green), `uv run uvicorn rag_server.main:app` boots and `/health` returns all clients reachable with the docker-compose stack.
- Grep gates (expect no hits outside the noted places): `Protocol` in `packages/rag-sdk/src` (only `integrations/litellm/schemas.py` SDK-payload protocols), `cast(` in both packages, `getattr(` (only `integrations/litellm` boundary parsing), `dict[str, object]` (none), `except Exception` (only `integrations/langfuse`, `integrations/litellm/error_translation.py`, and the FastAPI lifespan shutdown guards in `composition.py`).

# Optional Graph Implementation

## Overview

This module makes every graph consumer accept `GraphStore | None`:
- Strategies declare whether they need the graph, and their availability is exposed and enforced.
- `agentic` adapts its toolset to whether a graph is present.
- Ingestion, bootstrap and health work without Neo4j.

## Files to Modify/Create

- `domain/strategies/base.py`
  - `StrategyDeps`: `graph_store: GraphStore | None`, `graph_retriever: GraphRetriever | None`. Keep the field order so callers using kwargs don't change.
  - `RAGStrategy`: add `requires_graph: ClassVar[bool] = False`.
- `domain/strategies/knowledge_graph.py`: `requires_graph = True`.
- `domain/strategies/errors.py`: add `StrategyUnavailableError(RuntimeError)` with attributes `strategy_name` and `reason`. Its message is `f"strategy {name} is unavailable: {reason}"`.
- `domain/strategies/registry.py`
  - `build_strategy`: raise `StrategyUnavailableError(name, GRAPH_UNAVAILABLE_REASON)` when `strategy_class.requires_graph and deps.graph_store is None`.
  - Add `unavailable_strategies(strategies: Iterable[StrategyName], *, graph_enabled: bool) -> list[StrategyName]`.
  - Add `GRAPH_UNAVAILABLE_REASON`.
  - `available_strategies()` is pre-existing dead code. Leave it.
- `domain/strategies/schemas.py`: `StrategyParameterCatalog` gains `available: bool = True` and `unavailable_reason: str | None = None`.
- `application/execution.py`
  - `describe_strategy_parameters(*, graph_enabled: bool) -> list[StrategyParameterCatalog]`.
  - Add `ensure_strategies_available(strategies: Iterable[StrategyName], *, graph_enabled: bool) -> None`, which raises `StrategyUnavailableError` for the first unavailable strategy.
- `domain/strategies/agentic.py`: split the prompt into `AGENTIC_SYSTEM_PROMPT` (current) and `AGENTIC_SYSTEM_PROMPT_WITHOUT_GRAPH`, and pick one with `self.deps.graph_store is not None`.
- `domain/strategies/agentic_tools.py`: `tool_specs()` and `execute()` omit `follow_links` when `self._deps.graph_store is None`.
- `domain/chunking/schemas.py`: `IngestionReport` stays unchanged. The graph fields stay `int` and are reported as `0` without a graph.
- `application/ingestion/pipeline.py`: `graph_store: GraphStore | None`, plus the graph-step guards and the `_delete_existing` reorder.
- `application/knowledge_bases/bootstrap.py`: `graph_store: GraphStore | None`. Skip `_prune_orphaned_graph_knowledge_bases` when it is `None` and return `[]`.
- `api/schemas.py`: `HealthStatus` gets `database: bool` and `graph_store: bool | None`.
- `api/health.py`: new dependencies and the new status rule.

## Implementation Guidelines

### Strategy availability (orientative)

```python
# domain/strategies/registry.py
GRAPH_UNAVAILABLE_REASON = "no graph store configured; add a Neo4j connection in Infrastructure"


def unavailable_strategies(strategies, *, graph_enabled: bool) -> list[StrategyName]:
    return [
        name for name in strategies if STRATEGY_CLASSES[name].requires_graph and not graph_enabled
    ]
```

```python
# application/execution.py
def describe_strategy_parameters(*, graph_enabled: bool) -> list[StrategyParameterCatalog]:
    defaults = StrategyParameterSet()
    unavailable = set(unavailable_strategies(STRATEGY_CLASSES, graph_enabled=graph_enabled))
    return [
        StrategyParameterCatalog(
            strategy=strategy,
            parameters=_describe_strategy_parameters(type(defaults.for_strategy(strategy))),
            available=strategy not in unavailable,
            unavailable_reason=GRAPH_UNAVAILABLE_REASON if strategy in unavailable else None,
        )
        for strategy in STRATEGY_CLASSES
    ]
```

### Agentic without the graph

```python
AGENTIC_SYSTEM_PROMPT_WITHOUT_GRAPH = """You are a research agent navigating an OKF knowledge base.
You have tools: hybrid search over chunks and reading a full concept.
Strategy: search first, then read the most promising concepts when the snippets are not enough.
Cite concept paths in brackets, like [concepts/hybrid.md], for every claim you use.
Reply in the same language as the question.
When you have enough evidence, answer directly WITHOUT calling any more tools."""
```

```python
# agentic_tools.py
def tool_specs(self) -> list[ToolSpec]:
    specs = [search_tool_spec(self._search_result_count), read_concept_tool_spec()]
    if self._deps.graph_store is not None:
        specs.append(follow_links_tool_spec())
    return specs
```

Leave `follow_links` out of the `handlers` dict when there is no graph. A hallucinated call then returns the existing `"unknown tool: ..."` string instead of crashing.

### Ingestion pipeline

- `_ingest`: wrap the `ingest.sync_graph` span and the `delete_missing` call:

```python
edges_created, edges_skipped_broken, concepts_deleted_from_graph = 0, 0, 0
if self._graph_store is not None:
    with self._tracing.span("ingest.sync_graph") as graph_observation:
        edges_created, edges_skipped_broken = self._sync_graph(bundle)
        concepts_deleted_from_graph = self._graph_store.delete_missing(
            knowledge_base_id, [concept.path for concept in bundle.concepts]
        )
        graph_observation.update(metadata={...})
report = IngestionReport(..., concepts_deleted_from_graph=concepts_deleted_from_graph, ...)
```

  If this pushes `_ingest` over complexity 10, extract `_sync_graph_if_enabled(bundle, knowledge_base_id) -> tuple[int, int, int]`.

- `_delete_existing`: delete the **graph first** (when it is enabled and the index is the default one), then the vector collection. A graph outage then cannot leave a knowledge base without its vector index:

```python
def _delete_existing(self, collection, knowledge_base_id, index_id) -> None:
    owns_knowledge_graph = index_id == DEFAULT_INDEX_ID
    if owns_knowledge_graph and self._graph_store is not None:
        self._graph_store.delete_knowledge_base(knowledge_base_id)
    if self._vector_store.collection_info(collection) is not None:
        self._vector_store.delete_collection(collection)
```

### Health

```python
@health_router.get("/health", response_model=HealthStatus)
def health(
    vector_store: VectorStore = Depends(get_vector_store),
    app_database: AppDatabase = Depends(get_app_database),
    graph_store: GraphStore | None = Depends(get_graph_store),
) -> HealthStatus:
    vector_store_reachable = vector_store.heartbeat()
    database_reachable = app_database.is_reachable()
    graph_store_reachable = None if graph_store is None else graph_store.is_reachable()
    healthy = vector_store_reachable and database_reachable and graph_store_reachable is not False
    return HealthStatus(
        status="ok" if healthy else "degraded",
        vector_store=vector_store_reachable,
        database=database_reachable,
        graph_store=graph_store_reachable,
    )
```

`get_vector_store` can raise `InfrastructureUnavailableError` when Chroma is down at construction time. Catch it in `/health` and report `vector_store=False`. Use a small wrapper dependency, `_vector_store_or_none`, in `api/health.py` that returns `None` on that error. The same treatment applies to `get_app_database`. This fixes the documented "Chroma down → /health 500" limitation.

## Dependencies

- `get_app_database` and `get_graph_store` from module 06's composition.
- `InfrastructureUnavailableError` from module 02.

## Integration Notes

- Module 07 calls `ensure_strategies_available(strategies, graph_enabled=resolver.graph_enabled())` before execute, batch and evaluation submission, and maps `StrategyUnavailableError` to 409.
- Module 08 reads `available` and `unavailable_reason` from `GET /rag/strategies/parameters`, and reads `database` and `graph_store: boolean | null` from `/health`.

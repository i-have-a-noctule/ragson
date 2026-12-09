# Enriched retrieval

| | |
|---|---|
| **What changes** | Every architecture can search with an enriched query plan. The result records what enrichment did. |
| **Who notices** | Nobody directly. The server wires it in module 5. |
| **Files** | 1 new · 7 edited · 0 deleted |
| **Depends on** | [SDK query enrichment family](../01-sdk-query-enrichment-family/spec.md), [Retire multi_query](../02-retire-multi-query/spec.md), [Root folder filter](../03-root-folder-filter/spec.md) |

## Today → Proposed

**Today.** Each strategy sends `query.query` to its retriever as one search text. Only the deleted `multi_query` changed it.

**Proposed.** `EnrichedRetriever` wraps any retriever. It runs the chain, searches each query of the plan in the chosen root folders, and fuses the lists. Rerank and the answer still read the original question. `RAGResult.enrichment` holds the final plan and one record per step.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/retrieval/retrievers/enriched.py` | `NEW` | `+92 −0` | `EnrichedRetriever` and `with_root_folders`. |
| `packages/rag-sdk/src/rag_sdk/retrieval/schemas.py` | `EDIT` | `+9 −0` | `RetrieverName.ENRICHED`, `EnrichmentDetails` in the `RetrievalDetails` union. |
| `packages/rag-sdk/src/rag_sdk/strategies/run.py` | `EDIT` | `+31 −0` | Record `enrich.<technique>` steps, the inner search and fusion; keep `enrichment`. |
| `packages/rag-sdk/src/rag_sdk/strategies/schemas.py` | `EDIT` | `+9 −0` | `RAGQuery.query_enrichment`, `EnrichmentSummary`, `RAGResult.enrichment`, `StrategyParameterCatalog.enrichment_techniques`. |
| `packages/rag-sdk/src/rag_sdk/strategies/base.py` | `EDIT` | `+4 −0` | `supported_enrichments` ClassVar; `execute` stores `run.enrichment`. |
| `packages/rag-sdk/src/rag_sdk/strategies/rag_strategies/agentic.py` | `EDIT` | `~+14 −2` | An optional rewriting chain; the agent gets the rewritten question. |
| `packages/rag-sdk/src/rag_sdk/strategies/catalog.py` | `EDIT` | `~+18 −0` | `unsupported_enrichments(strategy, config)` and the catalog field. |
| `packages/rag-sdk/src/rag_sdk/strategies/errors.py` | `EDIT` | `~+10 −0` | `EnrichmentUnsupportedError(strategy, techniques)`. |

## Steps

### Unit 5 — `feat(retrieval): search with an enriched query plan`

- [ ] **15. Add the enrichment details.** Add `RetrieverName.ENRICHED` and `EnrichmentDetails` to `retrieval/schemas.py`.
    - *Done when* `RetrievalDetails` validates a payload with `kind="enrichment"`.
- [ ] **16. Add the retriever.** Write `enriched.py` as in Changes.
    - *Done when* a plan with two search queries runs two base searches and returns one fused ranking.
- [ ] **17. Record the steps.** Add the `EnrichmentDetails` case to `StrategyRun.record_retrieval`, and the `enrichment` property.
    - *Done when* a run records `enrich.decomposition`, `retrieve.<label>:0`, `retrieve.<label>:1` and `fuse.reciprocal_rank` in this order.

### Unit 6 — `feat(strategies): carry the enrichment config and its summary`

- [ ] **18. Extend the strategy DTOs.** Add `RAGQuery.query_enrichment`, `EnrichmentSummary`, `RAGResult.enrichment` and `StrategyParameterCatalog.enrichment_techniques`, all with defaults.
    - *Done when* a stored `RAGResult` without `enrichment` still validates.
- [ ] **19. Declare the supported techniques.** Add `supported_enrichments` to `RAGStrategy`, with all five techniques. Set `{REWRITING}` on `AgenticRAGStrategy`. Add `unsupported_enrichments` and `EnrichmentUnsupportedError`.
    - *Done when* `unsupported_enrichments("agentic", config_with_routing)` returns `(ROUTING,)`.
- [ ] **20. Rewrite the agentic question.** Give `AgenticRAGStrategy` an optional keyword-only `question_enrichment: QueryEnrichmentChain | None`. Run it before the agent, and record it with `run.record_enrichment`.
    - *Done when* the `NavigationRequest.question` is the rewritten query and `RAGResult.query` is the original question.

> [!WARNING]
> Do not change `RAGResult.query`. It must stay `query.query`, because the judge, the grounding check and the question-context similarity read it.

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/retrieval/retrievers/enriched.py` (new)

```diff
--- /dev/null
+++ b/packages/rag-sdk/src/rag_sdk/retrieval/retrievers/enriched.py
@@ -0,0 +1,92 @@
+from functools import partial
+from typing import override
+
+from rag_sdk.chunks.schemas import ConceptFilter
+from rag_sdk.core.fan_out import fan_out
+from rag_sdk.core.latency import measure_latency
+from rag_sdk.fusion.base import RankFusion
+from rag_sdk.fusion.schemas import FusionRequest
+from rag_sdk.query_enrichment.chain import QueryEnrichmentChain
+from rag_sdk.retrieval.base import Retriever
+from rag_sdk.retrieval.retrievers.hybrid import ranked_lists_of, total_usage
+from rag_sdk.retrieval.schemas import (
+    EnrichmentDetails,
+    FusionDetails,
+    Ranking,
+    RetrievalRequest,
+    RetrievalResult,
+    RetrieverName,
+)
+from rag_sdk.tracing.base import TracingRuntime
+
+
+def with_root_folders(
+    concept_filter: ConceptFilter | None, root_folders: tuple[str, ...]
+) -> ConceptFilter | None:
+    if not root_folders:
+        return concept_filter
+    if concept_filter is None:
+        return ConceptFilter(root_folders=root_folders)
+    return concept_filter.model_copy(update={"root_folders": root_folders})
+
+
+class EnrichedRetriever(Retriever):
+    """Enriches the question, searches every query of the plan in its folders, then fuses."""
+
+    name = RetrieverName.ENRICHED
+
+    def __init__(
+        self,
+        *,
+        enrichment: QueryEnrichmentChain,
+        base_retriever: Retriever,
+        rank_fusion: RankFusion,
+        available_root_folders: tuple[str, ...] = (),
+        tracing: TracingRuntime | None = None,
+    ) -> None:
+        super().__init__(tracing=tracing)
+        self._enrichment = enrichment
+        self._base_retriever = base_retriever
+        self._rank_fusion = rank_fusion
+        self._available_root_folders = available_root_folders
+
+    @override
+    def _retrieve(self, request: RetrievalRequest) -> Ranking:
+        outcome = self._enrichment.run(
+            question=request.query, available_root_folders=self._available_root_folders
+        )
+        plan = outcome.plan
+        results = self._search_all(request, plan.search_queries, plan.root_folders)
+        is_route_widened = bool(plan.root_folders) and not any(r.chunks for r in results)
+        if is_route_widened:
+            results = self._search_all(request, plan.search_queries, ())
+        details = EnrichmentDetails(
+            outcome=outcome,
+            route_widened=is_route_widened,
+            base=results[0].details if len(results) == 1 else None,
+        )
+        # StrategyRun.record_enrichment adds the enrichment usage, one model call per step.
+        usage = total_usage(results)
+        if len(results) == 1:
+            return Ranking(candidates=results[0].chunks, details=details, usage=usage)
+        with measure_latency("candidate_ranking"):
+            fusion = self._rank_fusion.fuse(
+                FusionRequest(ranked_lists=tuple(result.chunks for result in results))
+            )
+        fused_details = details.model_copy(update={"fusion": FusionDetails(
+            method=self._rank_fusion.name,
+            smoothing_constant=self._rank_fusion.smoothing_constant,
+            ranked_lists=ranked_lists_of(results, plan.search_queries),
+        )})
+        return Ranking(candidates=fusion.chunks, details=fused_details, usage=usage)
+
+    def _search_all(
+        self, request: RetrievalRequest, search_queries: tuple[str, ...], root_folders: tuple[str, ...]
+    ) -> list[RetrievalResult]:
+        concept_filter = with_root_folders(request.concept_filter, root_folders)
+        searches = [
+            partial(self._base_retriever.retrieve,
+                    request.model_copy(update={"query": query, "concept_filter": concept_filter}))
+            for query in search_queries
+        ]
+        return fan_out(searches)
```

> [!DECISION]
> Keep one search per query, each with the `top_k` of the request. The strategy already sets `top_k` to its candidate count before rerank, so no new parameter is needed.

> [!WARNING]
> A user filter and routing can both set `root_folders`. Replace the user value with the route only when the route is not empty; the `with_root_folders` rule above does this.

### `packages/rag-sdk/src/rag_sdk/retrieval/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/retrieval/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/retrieval/schemas.py
@@ -16,6 +16,7 @@ class RetrieverName(StrEnum):
     HYBRID = "hybrid"
     GRAPH = "graph"
+    ENRICHED = "enriched"
 
 
@@ -52,6 +53,17 @@ class GraphExpansionDetails(FrozenModel):
     neighbor_score_decay: float
+
+
+class EnrichmentDetails(FrozenModel):
+    kind: Literal["enrichment"] = "enrichment"
+    outcome: EnrichmentOutcome
+    route_widened: bool = False
+    base: FusionDetails | GraphExpansionDetails | None = None
+    fusion: FusionDetails | None = None
```

Add `EnrichmentDetails` to the `RetrievalDetails` discriminated union.

### `packages/rag-sdk/src/rag_sdk/strategies/run.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/strategies/run.py
+++ b/packages/rag-sdk/src/rag_sdk/strategies/run.py
@@ -67,12 +67,46 @@ class StrategyRun:
     def record_retrieval(self, result: RetrievalResult) -> None:
         match result.details:
+            case EnrichmentDetails():
+                self._record_enriched_search(result.details, result)
             case FusionDetails():
                 self._record_fusion(result.details, result.chunks)
             case GraphExpansionDetails():
                 self._record_graph_expansion(result.details, result)
             case None:
                 self._record_ranked_list("retrieve.vector", result.top_k, result.chunks)
         self.add_usage(result.usage)
+
+    @property
+    def enrichment(self) -> EnrichmentSummary | None:
+        return self._enrichment
+
+    def record_enrichment(self, outcome: EnrichmentOutcome, *, route_widened: bool = False) -> None:
+        for enrichment_step in outcome.steps:
+            self.add_usage(enrichment_step.usage)
+            self.step(
+                f"enrich.{enrichment_step.technique}",
+                {
+                    "search_queries": list(enrichment_step.search_queries),
+                    "root_folders": list(enrichment_step.root_folders),
+                },
+            )
+        self._enrichment = EnrichmentSummary.of(outcome, route_widened=route_widened)
+
+    def _record_enriched_search(self, details: EnrichmentDetails, result: RetrievalResult) -> None:
+        self.record_enrichment(details.outcome, route_widened=details.route_widened)
+        if details.fusion is None:
+            # One query: record the base search the way its own details say.
+            self._record_base_search(details.base, result)
+            return
+        for list_index, ranked_list in enumerate(details.fusion.ranked_lists):
+            self._record_ranked_list(
+                f"retrieve.{self._base_label(details)}:{list_index}",
+                ranked_list.top_k, ranked_list.chunks, query=ranked_list.label,
+            )
+        self._record_fusion_step(details.fusion, result.chunks, lists=len(details.fusion.ranked_lists))
```

> [!NOTE]
> `self.step` measures the time since the last mark. The enrichment steps therefore show their real time in the trace, and the base search steps follow them.

### `packages/rag-sdk/src/rag_sdk/strategies/base.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/strategies/base.py
+++ b/packages/rag-sdk/src/rag_sdk/strategies/base.py
@@ -32,9 +32,12 @@ class RAGStrategy(ModelBackedComponent):
     family: ClassVar[str] = "strategy"
     name: ClassVar[StrategyName]
     requirements: ClassVar[frozenset[StrategyRequirement]] = frozenset()
+    supported_enrichments: ClassVar[frozenset[EnrichmentTechnique]] = frozenset(
+        ENRICHMENT_ORDER
+    )
     label: ClassVar[str]
     short_label: ClassVar[str]
     description: ClassVar[str]
     pipeline: ClassVar[PipelineColumns]
@@ -58,6 +61,7 @@ class RAGStrategy(ModelBackedComponent):
             model=self.model_name,
             prompt_versions=prompts.versions(),
+            enrichment=run.enrichment,
             created_at=datetime.now(UTC),
         )
```

### `packages/rag-sdk/src/rag_sdk/strategies/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/strategies/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/strategies/schemas.py
@@ -812,6 +812,7 @@ class RAGQuery(FrozenModel):
     index_id: str = DEFAULT_INDEX_ID
     parameters: StrategyParameterSet = StrategyParameterSet()
+    query_enrichment: QueryEnrichmentConfig = QueryEnrichmentConfig()
     concept_filter: ConceptFilter | None = None
 
 
@@ -832,6 +833,15 @@ class ProviderProvenance(FrozenModel):
     via_fallback: bool = False
+
+
+class EnrichmentSummary(FrozenModel):
+    search_queries: tuple[str, ...]
+    root_folders: tuple[str, ...] = ()
+    route_widened: bool = False
+    steps: tuple[EnrichmentStep, ...] = ()
 
 
@@ -848,6 +858,7 @@ class RAGResult(FrozenModel):
     prompt_versions: dict[str, str] = Field(default_factory=dict[str, str])
+    enrichment: EnrichmentSummary | None = None
     providers_used: tuple[ProviderProvenance, ...] = ()
```

## Contracts

```python
# packages/rag-sdk/src/rag_sdk/strategies/catalog.py
def unsupported_enrichments(
    strategy: StrategyName, config: QueryEnrichmentConfig
) -> tuple[EnrichmentTechnique, ...]: ...

# StrategyParameterCatalog gets:
enrichment_techniques: list[EnrichmentTechnique]          # the strategy's supported_enrichments, in ENRICHMENT_ORDER

# packages/rag-sdk/src/rag_sdk/strategies/errors.py
class EnrichmentUnsupportedError(StrategyError):
    def __init__(self, *, strategy: StrategyName, techniques: tuple[EnrichmentTechnique, ...]) -> None: ...

# packages/rag-sdk/src/rag_sdk/retrieval/retrievers/enriched.py
class EnrichedRetriever(Retriever):
    def __init__(self, *, enrichment: QueryEnrichmentChain, base_retriever: Retriever,
                 rank_fusion: RankFusion, available_root_folders: tuple[str, ...] = (),
                 tracing: TracingRuntime | None = None) -> None: ...

# packages/rag-sdk/src/rag_sdk/strategies/rag_strategies/agentic.py
class AgenticRAGStrategy(RAGStrategy):
    supported_enrichments = frozenset({EnrichmentTechnique.REWRITING})
    def __init__(self, *, ..., question_enrichment: QueryEnrichmentChain | None = None, ...) -> None: ...
```

Trace step names (wire contract with `apps/web-frontend-ui`): `enrich.routing`, `enrich.rewriting`, `enrich.decomposition`, `enrich.expansion`, `enrich.hypothetical_answer`. Latency component: `query_enrichment`.

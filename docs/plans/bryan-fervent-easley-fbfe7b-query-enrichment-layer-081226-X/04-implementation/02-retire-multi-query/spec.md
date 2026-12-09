# Retire multi_query

| | |
|---|---|
| **What changes** | The `multi_query` architecture, the `query_transformation` family and `TransformedQueryRetriever` are deleted. |
| **Who notices** | Users of the console: Multi-query leaves Architectures and New experiment. Saved experiments with a `multi_query` contender no longer open. |
| **Files** | 0 new · 17 edited · 13 deleted |
| **Depends on** | [SDK query enrichment family](../01-sdk-query-enrichment-family/spec.md) (HyDE moves there first) |

## Today → Proposed

**Today.** `multi_query` is the only architecture that changes the question before search. It holds its own transformer family, retriever, trace step `llm.variants` and explainer scene.

**Proposed.** The query enrichment layer does this work for every architecture. The old code is gone, and `StrategyName` has six members.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/query_transformation/` (8 files) | `DELETE` | `~−260` | The whole family: base, schemas, errors, factory, prompts, two transformers, `__init__`. |
| `packages/rag-sdk/src/rag_sdk/retrieval/retrievers/transformed_query.py` | `DELETE` | `~−92` | Replaced by `EnrichedRetriever` in module 4. |
| `packages/rag-sdk/src/rag_sdk/strategies/rag_strategies/multi_query.py` | `DELETE` | `~−32` | The strategy class. |
| `apps/server/src/rag_server/application/strategies/builders/multi_query.py` | `DELETE` | `~−38` | The builder. |
| `apps/web-frontend-ui/src/features/strategies/ui/explainer-scene-multi-query.ts` | `DELETE` | `~−260` | The explainer scene. |
| `packages/rag-sdk/src/rag_sdk/strategies/schemas.py` | `EDIT` | `+0 −2` | Remove `"multi_query"`, `MultiQueryParameters`, `QUERY_TRANSFORMER_OPTIONS` and its sources. |
| `packages/rag-sdk/src/rag_sdk/retrieval/schemas.py` | `EDIT` | `+0 −9` | Remove `QUERY_EXPANSION`, `QueryExpansionDetails` and `TransformedQueryConfig`. |
| `packages/rag-sdk/src/rag_sdk/strategies/run.py` | `EDIT` | `~+0 −24` | Remove `_record_query_expansion` and its `match` case. |
| `packages/rag-sdk/src/rag_sdk/strategies/catalog.py` | `EDIT` | `~+0 −2` | Remove `MultiQueryRAGStrategy` from the catalog. |
| `packages/rag-sdk/src/rag_sdk/core/schemas.py` | `EDIT` | `~+0 −1` | Remove `"query_rewriting"` from `LatencyComponent`. |
| `packages/rag-sdk/src/rag_sdk/prompts/schemas.py` | `EDIT` | `~+0 −2` | Remove `RETRIEVE_QUERY_VARIANTS` and `QUERY_HYPOTHETICAL_ANSWER`. |
| `packages/rag-sdk/src/rag_sdk/testing/language_models.py` | `EDIT` | `~+0 −8` | Remove `VARIANTS_PROMPT_MARKER` and its reply. |
| `apps/server/src/rag_server/application/strategies/builders/registry.py` | `EDIT` | `~+0 −2` | Remove the `multi_query` builder. |
| `apps/server/src/rag_server/agents/testset_generation/prompts.py` | `EDIT` | `~+2 −2` | Say "query decomposition" where it says "multi-query". |
| `apps/server/benchmarks/experiments.py` | `EDIT` | `~+1 −1` | Remove `multi_query` from `DEFAULT_CONTENDERS`. |
| `.importlinter` | `EDIT` | `~+0 −2` | Remove `rag_sdk.query_transformation` from both contracts. |
| `apps/web-frontend-ui/src/features/strategies/ui/explainer-scenes.ts` | `EDIT` | `~+0 −2` | Remove the `multi_query` entry. |
| `apps/web-frontend-ui/src/features/strategies/model/explainer-sample.ts` | `EDIT` | `~+0 −40` | Remove `QUERY_VARIANTS`, `VARIANT_RANKINGS`, `MULTI_QUERY_RANKING`. |
| `apps/web-frontend-ui/src/features/experiments/model/stage-latency.ts` | `EDIT` | `~+0 −1` | Remove `query_rewriting`. |
| `apps/web-frontend-ui/src/features/testsets/model/query-types.ts` | `EDIT` | `~+2 −2` | Say "query decomposition" where it says "multi-query". |
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | `~+0 −60` | Regenerated with `pnpm generate:api`. |
| `apps/server/tests/test_multi_query.py`, `packages/rag-sdk/tests/test_query_transformation.py` | `DELETE` | `~−250` | They test deleted code. |
| `apps/server/tests/test_strategy_parameters.py`, `test_rag_strategies_integration.py`, `test_api_e2e.py`, `packages/rag-sdk/tests/test_prompts.py`, the two frontend tests | `EDIT` | `~+0 −80` | Remove the `multi_query` cases so `make check` passes. |

## What the user sees

```text
BEFORE                                         AFTER
Architectures                                  Architectures
  Simple · Hybrid BM25 · Hybrid rerank           Simple · Hybrid BM25 · Hybrid rerank
  Evidence judge · Knowledge graph               Evidence judge · Knowledge graph
  Multi-query · Agentic                          Agentic
Seven architectures                            Six architectures: query techniques move
                                               to the Query column of a contender
```

## Steps

### Unit 3 — `refactor(strategies): remove the multi_query architecture`

- [ ] **9. Delete the backend code.** Delete the family, the retriever, the strategy and the builder. Remove every reference in the edited Python files of the Files table.
    - *Done when* `git grep -i "multi_query\|query_transformation\|QueryExpansionDetails"` returns nothing in `packages` and `apps/server`.
- [ ] **10. Delete the frontend code.** Delete the scene, its sample data and its registry entry. Run `pnpm generate:api`.
    - *Done when* `pnpm --filter web-frontend-ui typecheck` passes.
- [ ] **11. Remove the obsolete test cases.** Delete the two test files and the `multi_query` cases in the other tests.
    - *Done when* `make check` passes.

> [!WARNING]
> Run step 9 only after module 1 is committed. `HypotheticalAnswerEnricher` replaces `HypotheticalAnswerTransformer`; HyDE must exist in one family at every commit.

> [!WARNING]
> Do not keep a legacy reader. The user removed `multi_query` entirely. An old experiment that names it raises `UnreadableExperimentError` (HTTP 410), and the user can delete it from the Experiments table.

## Changes

### `packages/rag-sdk/src/rag_sdk/retrieval/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/retrieval/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/retrieval/schemas.py
@@ -16,7 +16,6 @@ class RetrieverName(StrEnum):
     VECTOR = "vector"
     BM25 = "bm25"
     HYBRID = "hybrid"
     GRAPH = "graph"
-    QUERY_EXPANSION = "query_expansion"
 
 
@@ -46,12 +45,6 @@ class FusionDetails(FrozenModel):
     ranked_lists: tuple[RankedList, ...]
 
 
-class QueryExpansionDetails(FrozenModel):
-    kind: Literal["query_expansion"] = "query_expansion"
-    transformer: QueryTransformerName = QueryTransformerName.MULTI_QUERY
-    requested_variants: int
-    variants: tuple[str, ...]
-    fusion: FusionDetails
-
-
 class GraphExpansionDetails(FrozenModel):
```

Also remove `QueryExpansionDetails` from the `RetrievalDetails` union, `TransformedQueryConfig` at the end of the file, and the `QueryTransformerName` import.

### `packages/rag-sdk/src/rag_sdk/strategies/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/strategies/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/strategies/schemas.py
@@ -59,9 +59,8 @@ StrategyName = Literal[
     ...
-    "multi_query",
     "agentic",
 ]
@@ -700,9 +699,8 @@ STRATEGY_PARAMETER_MODELS: Mapping[StrategyName, type[StrategyParameters]] = {
     ...
-    "multi_query": MultiQueryParameters,
     "agentic": AgenticParameters,
 }
```

Also delete `MultiQueryParameters` (lines 536-625), `QUERY_TRANSFORMER_OPTIONS` (lines 170-182), `LANGCHAIN_MULTI_QUERY_SOURCE` and `RAG_FUSION_SOURCE` when nothing else reads it.

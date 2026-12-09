# Server wiring

| | |
|---|---|
| **What changes** | An experiment contender and `/rag/execute` accept `query_enrichment`. A new `enrichment_llm` role runs the LLM techniques. A new endpoint lists the techniques. |
| **Who notices** | API clients and the console. |
| **Files** | 1 new · 21 edited · 0 deleted |
| **Depends on** | [Enriched retrieval](../04-enriched-retrieval/spec.md) |

## Today → Proposed

**Today.** A contender has a strategy, an index, parameters and provider overrides for `llm` and `embedding`. The strategy builders give each strategy a plain retriever.

**Proposed.** A contender also has `query_enrichment`. The strategy factory reads it, builds the chain with the `enrichment_llm` model and the decision model, and wraps the retriever of each builder with `EnrichedRetriever`. `GET /rag/query-enrichment` returns one catalog entry per technique.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/application/providers/role_schemas.py` | `EDIT` | `+3 −0` | Add `ProviderRole.ENRICHMENT_LLM`, its capability and its selection field. |
| `apps/server/src/rag_server/config.py` | `EDIT` | `~+2 −0` | `enrichment_model: str = ""`, `enrichment_connection_id: str \| None = None`. |
| `apps/server/src/rag_server/application/providers/role_settings.py` | `EDIT` | `~+2 −0` | The `ENRICHMENT_LLM` case. |
| `apps/server/src/rag_server/application/providers/resolution.py` | `EDIT` | `~+12 −0` | Resolve `enrichment_llm` with a fallback to the LLM, like `judge_llm`. |
| `apps/server/src/rag_server/application/providers/schemas.py` | `EDIT` | `~+2 −0` | `enrichment_llm` on `ResolvedProvidersKey` and `ResolvedProviders`. |
| `apps/server/src/rag_server/application/providers/service.py` | `EDIT` | `~+4 −1` | `_effective_role_defaults` shows the LLM fallback of the new role. |
| `apps/server/src/rag_server/application/strategies/schemas.py` | `EDIT` | `~+3 −0` | `StrategyComponents.enrichment_language_model` and `decision_model`. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `~+8 −1` | Build the two new components; give the factory a `RootFolderReader`. |
| `apps/server/src/rag_server/application/knowledge_bases/root_folders.py` | `NEW` | `~+30` | `RootFolderReader.root_folders(knowledge_base_ids)`. |
| `apps/server/src/rag_server/application/strategies/factory.py` | `EDIT` | `~+14 −2` | Reject unsupported techniques; pass the chain and the folders to the build context. |
| `apps/server/src/rag_server/application/strategies/builders/base.py` | `EDIT` | `~+4 −0` | `StrategyBuildContext.enrichment` and `available_root_folders`. |
| `apps/server/src/rag_server/application/strategies/builders/parts.py` | `EDIT` | `+15 −0` | `StrategyParts.enriched(retriever)`. |
| `apps/server/src/rag_server/application/strategies/builders/simple.py`, `hybrid_bm25.py`, `hybrid_bm25_rerank.py`, `evidence_judge.py`, `knowledge_graph.py` | `EDIT` | `~+5 −5` | Wrap the retriever with `parts.enriched(...)`. |
| `apps/server/src/rag_server/application/strategies/builders/agentic.py` | `EDIT` | `~+1 −0` | Pass `question_enrichment=context.enrichment`. |
| `apps/server/src/rag_server/application/jobs/schemas.py` | `EDIT` | `+2 −0` | `query_enrichment` on `ContenderRequest` and `Contender`. |
| `apps/server/src/rag_server/application/jobs/contenders.py` | `EDIT` | `~+4 −1` | Copy the field; merge `enrichment_llm`; compare it for the matching baseline. |
| `apps/server/src/rag_server/application/jobs/service.py` | `EDIT` | `+1 −0` | `_contender_query` passes `query_enrichment`. |
| `apps/server/src/rag_server/api/experiments/router.py` | `EDIT` | `~+8 −0` | Return 422 for a technique the strategy does not support or that is unavailable. |
| `apps/server/src/rag_server/api/rag/schemas.py` | `EDIT` | `~+2 −0` | `ExecuteQueryRequest.query_enrichment`. |
| `apps/server/src/rag_server/api/rag/router.py` | `EDIT` | `~+10 −0` | `GET /rag/query-enrichment`. |

## Steps

### Unit 7 — `feat(providers): add the enrichment_llm role`

- [ ] **21. Add the role.** Add `ENRICHMENT_LLM = "enrichment_llm"` with capability `LLM`. Add its settings and its `role_settings` case.
    - *Done when* `make lint` passes; `assert_never` in `role_settings` covers the new member.
- [ ] **22. Resolve the role.** Resolve `enrichment_llm` like `judge_llm`: the selection, then the role default, then `settings.enrichment_model` on the LLM connection, then the LLM itself. Mark the last two with `via_fallback=True`.
    - *Done when* a request with no `enrichment_llm` resolves to the LLM model.
- [ ] **23. Merge the role per contender.** Add `enrichment_llm` to `merged_selections`.
    - *Done when* a contender override of `enrichment_llm` wins over the shared selection.

### Unit 8 — `feat(experiments): run contenders with query enrichment`

- [ ] **24. Add the components.** Add `enrichment_language_model: LanguageModel` and `decision_model: DecisionModel | None` to `StrategyComponents`, and build them in `_strategy_components_for_key`.
    - *Done when* the components of an experiment without a decision role have `decision_model is None`.
- [ ] **25. Add the root folder reader.** Write `root_folders.py`. It lists the top-level, non-hidden directories of each knowledge base source.
    - *Done when* the reader returns `customers, finance, guides, …` for `noctule_corp`.
- [ ] **26. Build the chain in the factory.** In `StrategyFactory.build`, raise `EnrichmentUnsupportedError` for an unsupported technique. Build the chain with `build_query_enrichment`. Read the root folders only when routing is on.
    - *Done when* a `simple` contender with rewriting gets an `EnrichedRetriever`, and one without enrichment gets the plain retriever.
- [ ] **27. Wrap each retriever.** Call `parts.enriched(...)` in the five retrieval builders. Pass the chain to the agentic builder.
    - *Done when* each architecture except agentic records `enrich.rewriting` when rewriting is on.
- [ ] **28. Carry the contender field.** Add `query_enrichment` to `ContenderRequest`, `Contender`, `ExecuteQueryRequest` and `_contender_query`. Add it to `_runs_the_same_configuration`.
    - *Done when* an experiment saved before this change still loads.
- [ ] **29. Reject bad configurations early.** In `POST /experiments`, return 422 when a technique is not supported by the strategy, or when routing has no decision model.
    - *Done when* an agentic contender with routing gets HTTP 422 with the technique in the detail.

### Unit 9 — `feat(rag): list the query enrichment techniques`

- [ ] **30. Add the catalog endpoint.** Add `GET /rag/query-enrichment`, which returns `enrichment_catalog(decision_model_available=...)`.
    - *Done when* the response has five entries, and routing is unavailable when no decision model is configured.

> [!WARNING]
> Keep `decision` shared. Routing reads the experiment's decision role. The `correctness_judge_is_shared` validator already rejects a per-contender decision model; do not relax it.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/server/src/rag_server/application/providers/role_schemas.py`

```diff
--- a/apps/server/src/rag_server/application/providers/role_schemas.py
+++ b/apps/server/src/rag_server/application/providers/role_schemas.py
@@ -12,15 +12,17 @@ class ProviderRole(StrEnum):
     LLM = "llm"
     JUDGE_LLM = "judge_llm"
+    ENRICHMENT_LLM = "enrichment_llm"
     EMBEDDING = "embedding"
     DECISION = "decision"
     RERANK = "rerank"
 
 
 ROLE_CAPABILITY: dict[ProviderRole, ProviderCapability] = {
     ProviderRole.LLM: ProviderCapability.LLM,
     ProviderRole.JUDGE_LLM: ProviderCapability.LLM,
+    ProviderRole.ENRICHMENT_LLM: ProviderCapability.LLM,
     ProviderRole.EMBEDDING: ProviderCapability.EMBEDDING,
@@ -35,6 +37,7 @@ class ProviderSelections(FrozenModel):
     llm: ProviderSelection | None = None
     judge_llm: ProviderSelection | None = None
+    enrichment_llm: ProviderSelection | None = None
     embedding: ProviderSelection | None = None
```

### `apps/server/src/rag_server/application/jobs/schemas.py`

```diff
--- a/apps/server/src/rag_server/application/jobs/schemas.py
+++ b/apps/server/src/rag_server/application/jobs/schemas.py
@@ -79,6 +79,7 @@ class ContenderRequest(BaseModel):
     index_id: str = Field(default=DEFAULT_INDEX_ID, min_length=1)
     parameters: StrategyParameterSet = StrategyParameterSet()
+    query_enrichment: QueryEnrichmentConfig = QueryEnrichmentConfig()
     providers: ProviderSelections = ProviderSelections()
 
@@ -133,6 +134,7 @@ class Contender(BaseModel):
     index_id: str
     parameters: StrategyParameterSet
+    query_enrichment: QueryEnrichmentConfig = QueryEnrichmentConfig()
     provider_selections: ProviderSelections
     providers_used: list[ProviderProvenance] = Field(default_factory=list)
```

> [!DECISION]
> Keep `query_enrichment` outside `StrategyParameterSet`. It applies to every strategy, and `AgenticParameters` does not share a base with the other parameter models.

### `apps/server/src/rag_server/application/jobs/service.py`

```diff
--- a/apps/server/src/rag_server/application/jobs/service.py
+++ b/apps/server/src/rag_server/application/jobs/service.py
@@ -115,8 +115,9 @@ def _contender_query(contender: Contender, question: str, knowledge_base_id: str) -> RAGQuery:
     return RAGQuery(
         query=question,
         strategy=contender.strategy,
         knowledge_base_ids=(knowledge_base_id,),
         index_id=contender.index_id,
         parameters=contender.parameters,
+        query_enrichment=contender.query_enrichment,
     )
```

### `apps/server/src/rag_server/application/strategies/builders/parts.py`

```diff
--- a/apps/server/src/rag_server/application/strategies/builders/parts.py
+++ b/apps/server/src/rag_server/application/strategies/builders/parts.py
@@ -136,3 +136,19 @@ class StrategyParts:
         ...
+
+    def enriched(self, retriever: Retriever) -> Retriever:
+        """The retriever itself when no technique is on; else it searches the enriched plan."""
+        enrichment = self.context.enrichment
+        if enrichment is None:
+            return retriever
+        return EnrichedRetriever(
+            enrichment=enrichment,
+            base_retriever=retriever,
+            rank_fusion=self.rank_fusion(
+                RankFusionConfig(method=RankFusionName.RECIPROCAL_RANK)
+            ),
+            available_root_folders=self.context.available_root_folders,
+            tracing=self.tracing,
+        )
```

> [!WARNING]
> Do not wrap the search tool of the agentic builder. The user chose "rewrite the question only" for agentic.

### `apps/server/src/rag_server/application/knowledge_bases/root_folders.py` (new)

```python
class RootFolderReader:
    """The routing targets of a knowledge base: the top-level folders of its source."""

    def __init__(self, *, sources: KnowledgeBaseSourceLookup) -> None: ...

    def root_folders(self, knowledge_base_ids: Sequence[str]) -> tuple[str, ...]:
        # 1. Resolve each id to its KnowledgeBaseSource (application/knowledge_bases/registry.py).
        # 2. List the directories of source.root whose name does not start with ".".
        # 3. Return the sorted union of their names.
        ...
```

> [!WARNING]
> Skip hidden folders. An uploaded knowledge base keeps its parses in `.parsed/`, which holds no concept.

## Contracts

```text
GET /rag/query-enrichment  →  200 list[EnrichmentTechniqueCatalog]   (see module 1, Contracts)

POST /experiments  ContenderRequest.query_enrichment: QueryEnrichmentConfig   (default: every technique off)
                   ContenderRequest.providers.enrichment_llm: ProviderSelection | None
                   422 when unsupported_enrichments(strategy, query_enrichment) is not empty,
                   or when routing is on and no decision model resolves

POST /rag/execute  ExecuteQueryRequest.query_enrichment: QueryEnrichmentConfig

GET /experiments/{id}  Contender.query_enrichment, RAGResult.enrichment (module 4)
```

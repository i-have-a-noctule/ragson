# Search tool context delivery (CER-92)

| | |
|---|---|
| **What changes** | A contender of a non-agentic architecture can give the context through a search tool with metadata filters instead of injected passages. |
| **Who notices** | The user who builds a contender, and the experiment results. |
| **Files** | 3 new · 16 edited · 0 deleted |
| **Depends on** | [Stage audit capture](../03-stage-audit-capture/spec.md) (tool calls are audit stages) |

## Today → Proposed

**Today.** Simple, hybrid BM25, hybrid rerank, evidence judge and knowledge graph always retrieve first, then inject the passages in the answer prompt. The agentic search tool takes only `query` and `top_k`.

**Proposed.** `context_delivery` is "Inject passages" (default) or "Search tool". In tool mode the answer model calls `search(query, filters)` up to `max_searches` times. Each call runs the contender's own enrichment, retrieval, rerank and selection. The agentic search tool takes the same filters.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/strategies/schemas.py` | `EDIT` | `~+25` | `ContextDeliveryName`; `context_delivery` and `max_searches` on `RankedRetrievalParameters`. |
| `packages/rag-sdk/src/rag_sdk/core/parameters.py` | `EDIT` | `~+15` | `ParameterCondition`; `ParameterSpec.shown_when`; read it from `json_schema_extra`. |
| `packages/rag-sdk/src/rag_sdk/strategies/pipeline.py` | `EDIT` | `~+2 −1` | `ANSWER.parameter_names` adds both parameters. |
| `packages/rag-sdk/src/rag_sdk/chunks/schemas.py` | `EDIT` | `~+20` | `ConceptFilter.combined_with`; `KnowledgeBaseVocabulary`. |
| `packages/rag-sdk/src/rag_sdk/strategies/agent_tools/search_filters.py` | `NEW` | `+80` | Filter arguments: JSON schema from the vocabulary, parse to `ConceptFilter`. |
| `packages/rag-sdk/src/rag_sdk/strategies/agent_tools/search.py` | `EDIT` | `+18 −6` | Accept filters; combine with the context filter. |
| `packages/rag-sdk/src/rag_sdk/strategies/search_tool_answering.py` | `NEW` | `+120` | `answer_with_search_tool(...)`: the tool loop. |
| `packages/rag-sdk/src/rag_sdk/answering/prompts.py` | `EDIT` | `~+30` | `SearchToolAnswerPrompt`, `SearchToolForcedAnswerPrompt`. |
| `packages/rag-sdk/src/rag_sdk/prompts/schemas.py` | `EDIT` | `+2` | `ANSWER_SEARCH_TOOL`, `ANSWER_SEARCH_TOOL_FORCED`. |
| `packages/rag-sdk/src/rag_sdk/strategies/base.py` | `EDIT` | `~+40 −10` | Split `_execute` into `_passages_for(question, filter, run)` and the delivery branch. |
| `packages/rag-sdk/src/rag_sdk/strategies/rag_strategies/*.py` (5 files) | `EDIT` | `~+3 each` | Pass the answer language model and the vocabulary to the base. |
| `apps/server/src/rag_server/application/strategies/builders/parts.py` | `EDIT` | `~+20` | `answer_language_model`, `knowledge_base_vocabulary()`. |
| `apps/server/src/rag_server/application/knowledge_bases/vocabulary.py` | `NEW` | `+40` | Build the tags, types and root folders from the loaded concepts. |
| `apps/server/src/rag_server/application/jobs/contenders.py` | `EDIT` | `~+20` | `ensure_tool_calling(contenders)` before the run. |
| `apps/server/src/rag_server/api/experiments/router.py` | `EDIT` | `~+4` | Map `ModelCannotCallToolsError` to 422 with the contender name. |
| `apps/server/src/rag_server/application/strategies/builders/agentic.py` | `EDIT` | `~+3` | Pass the vocabulary to `SearchTool`. |

## Steps

### Unit 8 — `feat(strategies): add the context delivery parameters`

- [ ] **1. Add `ContextDeliveryName` and the parameters.** `context_delivery` is a `choice` with "Inject passages" and "Search tool". `max_searches` is an integer from 1 to 10, default 3.
    - *Done when* `GET /rag/strategies/parameters` lists both under the Answer stage of the five architectures.
- [ ] **2. Add `shown_when`.** `parameter_guidance(..., shown_when=ParameterCondition(parameter="context_delivery", equals="search_tool"))` sets it on `max_searches`.
    - *Done when* the catalog JSON has `shown_when` on `max_searches` only.

### Unit 9 — `feat(strategies): answer through a filtered search tool`

- [ ] **3. Add the search filters.** The tool schema lists `concept_types`, `tags`, `statuses`, `trust_tiers` and `root_folders` as enums of the knowledge base values, plus `exclude_stale`. An empty filter is no filter.
    - *Done when* an unknown tag in the arguments returns a tool error text, not an exception.
- [ ] **4. Split the strategy bases.** `_passages_for(search_query, concept_filter, run)` runs enrichment, retrieval, rerank and selection. Inject mode calls it once with the question.
    - *Done when* every existing strategy test passes with no change.
- [ ] **5. Add the tool loop.** Each turn calls the answer model with the search tool. A reply with no tool call is the answer. At `max_searches` the forced prompt answers from the passages found.
    - *Done when* a fake model that calls search twice gets two `tool_call` audit stages and a final answer.
- [ ] **6. Give filters to the agentic search tool.** Combine the model filter with `context.concept_filter` with AND.
    - *Done when* an agentic run with `tags=["billing"]` returns only billing chunks.

> [!WARNING]
> Keep `RAGResult.query` as the original question. The judge reads it. Only the search tool receives the model's search queries.

### Unit 10 — `feat(experiments): refuse tool mode for models without tool calling`

- [ ] **7. Check before the run.** For each contender in tool mode, resolve the `llm` role and read `tool_calling_support`. Raise `ModelCannotCallToolsError` when it is `False`.
    - *Done when* `POST /experiments` returns 422 that names the contender and the model.
- [ ] **8. Regenerate the types.** Run `pnpm generate:api`.
    - *Done when* `schema.gen.ts` has `context_delivery`, `max_searches` and `shown_when`.

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/strategies/base.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/strategies/base.py
+++ b/packages/rag-sdk/src/rag_sdk/strategies/base.py
@@ -93,14 +93,24 @@ class RetrieveAndAnswerStrategy(RAGStrategy):
     @override
     def _execute(self, query: RAGQuery, run: StrategyRun) -> StrategyOutcome:
-        retrieval = self._retriever.retrieve(...)
-        run.record_retrieval(retrieval)
-        selection = select_context(self._selectors, retrieval.chunks, self._config.top_k)
-        record_selection(run, selection)
-        return answer_with(self._answer_generator, query, selection.passages, run)
+        if self._config.context_delivery is ContextDeliveryName.SEARCH_TOOL:
+            return answer_with_search_tool(
+                SearchToolAnswering(
+                    language_model=self._answer_language_model,
+                    vocabulary=self._vocabulary,
+                    max_searches=self._config.max_searches,
+                    temperature=self._config.answer_temperature,
+                ),
+                query,
+                search=lambda text, concept_filter: self._passages_for(query, text, concept_filter, run),
+                run=run,
+            )
+        passages = self._passages_for(query, query.query, query.concept_filter, run)
+        return answer_with(self._answer_generator, query, passages, run)
```

### `packages/rag-sdk/src/rag_sdk/strategies/agent_tools/search.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/strategies/agent_tools/search.py
+++ b/packages/rag-sdk/src/rag_sdk/strategies/agent_tools/search.py
@@ -21,4 +21,5 @@
 class SearchToolArguments(FrozenModel):
     query: str
     top_k: int | None = Field(default=None, ge=MINIMUM_SEARCH_TOP_K, le=MAXIMUM_SEARCH_TOP_K)
+    filters: SearchFilterArguments = SearchFilterArguments()
@@ -85,7 +86,9 @@ def run(self, arguments, context) -> AgentToolOutput:
         search_arguments = SearchToolArguments.model_validate(arguments)
+        concept_filter = search_arguments.filters.combined_with(context.concept_filter)
         retrieval = self._search_retriever.retrieve(
             RetrievalRequest(
                 ...
-                concept_filter=context.concept_filter,
+                concept_filter=concept_filter,
             )
         )
```

> [!DECISION]
> The tool runs the contender's full pipeline, not a bare retriever. Inject mode and tool mode then differ only in who decides the search query and the filters.

## Contracts

```python
class ContextDeliveryName(StrEnum):
    INJECT = "inject"
    SEARCH_TOOL = "search_tool"


class ParameterCondition(FrozenModel):
    parameter: str
    equals: str | int | float | bool


class KnowledgeBaseVocabulary(FrozenModel):
    concept_types: tuple[str, ...] = ()
    tags: tuple[str, ...] = ()
    statuses: tuple[str, ...] = ()
    trust_tiers: tuple[str, ...] = ()
    root_folders: tuple[str, ...] = ()


# On RankedRetrievalParameters
context_delivery: ContextDeliveryName = ContextDeliveryName.INJECT
max_searches: int = Field(default=3, ge=1, le=10)
```

# Server wiring

| | |
|---|---|
| **What changes** | The draft pipeline applies the tabular strategy of the knowledge base and stores its tables. The strategy factory gives the agent the new tools when their conditions are true. |
| **Who notices** | Users who create a knowledge base, and every agentic run. |
| **Files** | 1 new · 8 edited · 0 deleted |
| **Depends on** | [Format-aware authoring](../02-format-aware-authoring/spec.md), [Chunk routing and breadcrumbs](../03-chunk-routing-and-breadcrumbs/spec.md), [Pluggable agent tools](../05-pluggable-agent-tools/spec.md) |

## Today → Proposed

**Today.** `compose_bundle` sends every conversion to one composer. Publish keeps the originals, the converted markdown and the bundle. The agentic strategy always gets the same three tools, except `follow_links`, which needs a graph store.

**Proposed.**
- The draft form sends `tabular_strategy`, and `upload.json` stores it.
- `compose_bundle` runs `FormatRoutedAuthoring` and writes `draft/tables.sqlite3`.
- Publish moves `draft/tables.sqlite3` to `<uploads>/<kb>/tables.sqlite3`.
- For each query, `OptionalAgentTools` adds `read_document` when the toggle is on and an index of the query has breadcrumbs.
- It adds `query_table` when the toggle is on and a knowledge base of the query has tables.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/application/knowledge_base_drafts/schemas.py` | `EDIT` | `~+12` | `UploadManifest.tabular_strategy` (default `table_profiles`), `KnowledgeBaseDraft.tabular_strategy`, `tables_database` and `draft_tables_database` paths. |
| `apps/server/src/rag_server/application/knowledge_base_drafts/factory.py` | `EDIT` | `~+25` | `build_table_profile_author(strategy, *, models, tracing)` returns `None` for `rows_as_text`. |
| `apps/server/src/rag_server/application/knowledge_base_drafts/pipeline.py` | `EDIT` | `+14 −4` | `compose_bundle` routes by format and writes the tables. |
| `apps/server/src/rag_server/application/knowledge_base_drafts/service.py` | `EDIT` | `~+8 −2` | `start_draft` resolves the strategy (form, then manifest, then default) and passes it on. |
| `apps/server/src/rag_server/application/knowledge_base_drafts/publishing.py` | `EDIT` | `~+10` | Move or remove `tables.sqlite3` with the other draft files. Write `tabular_strategy` to `upload.json`. |
| `apps/server/src/rag_server/api/knowledge_bases/router.py` | `EDIT` | `~+3` | `tabular_strategy: TabularStrategy \| None = Form(default=None)` on the draft route. |
| `apps/server/src/rag_server/application/strategies/optional_agent_tools.py` | `NEW` | `~+70` | `OptionalAgentTools.for_query(query, components, parameters)`. |
| `apps/server/src/rag_server/application/strategies/factory.py` | `EDIT` | `+22 −11` | `_agentic_strategy` builds the tool list. It now takes the query. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `~+6 −1` | Give `StrategyFactory` an `OptionalAgentTools` built from the settings. |
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | `~+10` | Regenerated: `TabularStrategy`, the draft form field, the manifest field. |

## Steps

### Unit 9 — `feat(server): choose the tabular strategy per knowledge base and store tables`

- [ ] **1. Add the strategy to the manifest and the draft.** A manifest without the field reads as `table_profiles`.
    - *Done when* the existing `upload.json` files load with no error.
- [ ] **2. Add `build_table_profile_author`.** Use `LanguageModelTableDescriber` when the composer models include a language model. Otherwise use `TemplateTableDescriber`.
    - *Done when* `rows_as_text` returns `None` and the draft output is the same as today.
- [ ] **3. Route `compose_bundle` by format and write the tables.** Follow `## Changes`.
    - *Done when* a draft of `travel-expenses-2026.csv` gives one `tables/travel_expenses_2026.md` concept and a `draft/tables.sqlite3` with 150 rows.
- [ ] **4. Publish the tables file.** Replace the old file, or remove it when the draft has no tables.
    - *Done when* a published knowledge base has `tables.sqlite3` next to `upload.json`.
- [ ] **5. Accept the form field and regenerate the API types.** Run `pnpm --filter web-frontend-ui generate:api`.
    - *Done when* `make check-api-contract` passes.

> [!WARNING]
> Write `tables.sqlite3` in the draft folder first. Publish swaps it with the bundle, so a failed draft never changes the live tables.

### Unit 10 — `feat(server): give the agent the new tools when their conditions hold`

- [ ] **6. Add `OptionalAgentTools`.** It reads the collection manifest of each queried knowledge base for `query.index_id`, and it checks `chunking.include_breadcrumb`. It asks the `SqliteTableStore` for table ids.
    - *Done when* an index without breadcrumbs gives no `read_document`, and a knowledge base without `tables.sqlite3` gives no `query_table`.
- [ ] **7. Build the tool list in the factory.** Follow `## Changes`. Pass the query to `_agentic_strategy`.
    - *Done when* an agentic run on a breadcrumb index of a CSV knowledge base lists five tools (four without a graph store).
- [ ] **8. Wire `OptionalAgentTools` in `composition.py`.** Use `knowledge_base_uploads_directory` from the settings.
    - *Done when* `make lint` passes, including `lint-imports`.

> [!WARNING]
> Read the manifest once for each query, not once for each tool call. `describe_collection` is a network call on remote vector stores.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/server/src/rag_server/application/knowledge_base_drafts/pipeline.py`

```diff
--- a/apps/server/src/rag_server/application/knowledge_base_drafts/pipeline.py
+++ b/apps/server/src/rag_server/application/knowledge_base_drafts/pipeline.py
@@ -172,28 +172,38 @@ def compose_bundle(
 def compose_bundle(
     draft: KnowledgeBaseDraft,
     paths: KnowledgeBaseUploadPaths,
     conversions: Sequence[ConversionResult],
     previous_log: tuple[ComposedLogEntry, ...],
     *,
     composer_name: BundleComposerName,
+    tabular_strategy: TabularStrategy,
     models: ComposerModels,
     settings: Settings,
     tracing: TracingRuntime,
     progress: ProgressListener,
 ) -> tuple[CompositionResult, list[DraftTreeEntry]]:
-    composer = build_bundle_composer(
-        composer_name, models=models, settings=settings, tracing=tracing
-    )
-    composition = composer.compose(
+    authoring = FormatRoutedAuthoring(
+        composer=build_bundle_composer(
+            composer_name, models=models, settings=settings, tracing=tracing
+        ),
+        table_author=build_table_profile_author(
+            tabular_strategy, models=models, tracing=tracing
+        ),
+    )
+    routed = authoring.compose(
         CompositionRequest(
             knowledge_base_id=draft.knowledge_base_id,
             title=draft.title,
             documents=tuple(conversions),
             generated_at=draft.started_at,
             previous_log=previous_log,
         ),
         progress=progress,
     )
+    composition = routed.composition
+    paths.draft_tables_database.unlink(missing_ok=True)
+    if routed.tables:
+        write_tables(paths.draft_tables_database, routed.tables)
     written_paths = write_okf_bundle(
         composition.bundle,
         paths.draft_bundle,
```

### `apps/server/src/rag_server/application/strategies/factory.py`

```diff
--- a/apps/server/src/rag_server/application/strategies/factory.py
+++ b/apps/server/src/rag_server/application/strategies/factory.py
@@ -164,16 +164,27 @@ class StrategyFactory:
     def _agentic_strategy(
-        self, components: StrategyComponents, parameters: AgenticParameters
+        self, query: RAGQuery, components: StrategyComponents, parameters: AgenticParameters
     ) -> RAGStrategy:
-        return AgenticRAGStrategy(
-            language_model=components.language_model,
-            search_retriever=self._hybrid_retriever(
-                components, parameters=None, candidate_count=None
-            ),
-            concept_lookup=ConceptLookup(
-                loader=self._knowledge_base_loader,
-                knowledge_bases_directory=self._knowledge_bases_directory,
-            ),
-            graph_store=components.graph_store,
+        concept_lookup = ConceptLookup(
+            loader=self._knowledge_base_loader,
+            knowledge_bases_directory=self._knowledge_bases_directory,
+        )
+        tools: list[AgentTool] = [
+            SearchTool(
+                search_retriever=self._hybrid_retriever(
+                    components, parameters=None, candidate_count=None
+                ),
+                search_result_count=parameters.search_result_count,
+            ),
+            ReadConceptTool(concept_lookup=concept_lookup),
+        ]
+        if components.graph_store is not None:
+            tools.append(
+                FollowLinksTool(concept_lookup=concept_lookup, graph_store=components.graph_store)
+            )
+        tools.extend(self._optional_agent_tools.for_query(query, components, parameters))
+        return AgenticRAGStrategy(
+            language_model=components.language_model,
+            tools=tuple(tools),
             parameters=parameters,
             tracing=self._tracing,
         )
```

> [!DECISION]
> `read_document` is available when at least one queried knowledge base has a breadcrumb index. The reader searches every queried knowledge base. A read from a knowledge base without breadcrumbs is harmless, because the agent only knows file names that breadcrumbs showed.

### `apps/server/src/rag_server/application/strategies/optional_agent_tools.py` (new)

```python
class OptionalAgentTools:
    def __init__(self, *, settings: Settings) -> None:
        self._table_store = SqliteTableStore(
            database_path_of=lambda knowledge_base_id: (
                upload_paths(settings, knowledge_base_id).tables_database
            )
        )
        self._document_reader = ConvertedMarkdownReader(
            converted_directory_of=lambda knowledge_base_id: (
                upload_paths(settings, knowledge_base_id).converted
            )
        )

    def for_query(
        self, query: RAGQuery, components: StrategyComponents, parameters: AgenticParameters
    ) -> tuple[AgentTool, ...]:
        tools: list[AgentTool] = []
        if parameters.read_document_tool and self._has_breadcrumb_index(query, components):
            tools.append(ReadDocumentTool(document_reader=self._document_reader))
        if parameters.query_table_tool and any(
            self._table_store.table_ids(knowledge_base_id)
            for knowledge_base_id in query.knowledge_base_ids
        ):
            tools.append(
                QueryTableTool(table_store=self._table_store, max_rows=parameters.max_query_rows)
            )
        return tuple(tools)

    def _has_breadcrumb_index(self, query: RAGQuery, components: StrategyComponents) -> bool:
        namer = CollectionNamer(embedding_model_name=components.embedding_model.model_name)
        for knowledge_base_id in query.knowledge_base_ids:
            collection = components.vector_store.describe_collection(
                namer.collection_for(knowledge_base_id, query.index_id)
            )
            if (
                collection
                and collection.manifest
                and collection.manifest.chunking.include_breadcrumb
            ):
                return True
        return False
```

## Contracts

```python
class UploadManifest(FrozenModel):
    ...
    tabular_strategy: TabularStrategy = TabularStrategy.TABLE_PROFILES


class KnowledgeBaseUploadPaths(FrozenModel):
    @property
    def tables_database(self) -> Path:  # <uploads>/<kb>/tables.sqlite3
        return self.root / TABLES_DATABASE_FILE_NAME

    @property
    def draft_tables_database(self) -> Path:  # <uploads>/<kb>/draft/tables.sqlite3
        return self.draft / TABLES_DATABASE_FILE_NAME


# POST /knowledge-bases/{knowledge_base_id}/draft  (multipart)
tabular_strategy: "table_profiles" | "rows_as_text" | null
```

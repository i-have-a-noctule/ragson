# Index build: tables, parses and agent tools

| | |
|---|---|
| **What changes** | The index build creates the table data from the parse: SQL tables and profiles for `table_profiles`, row chunks for `rows_as_text`. Each index keeps its own tables. |
| **Who notices** | The user who builds an index (a new Tables choice) and the agentic strategy (`query_table`, `read_document`). |
| **Files** | 3 new · 11 edited · 0 deleted |
| **Depends on** | [SDK: OKF asset bundle](../01-sdk-okf-asset-bundle/spec.md), [SDK: per-file organisers](../02-sdk-asset-organisers/spec.md) |

## Today → Proposed

**Today.** Table rows and profile concepts are written at KB creation, into one `tables.sqlite3` per knowledge base. A concept counts as a table profile when it has a `table://` source. `read_document` reads `uploads/<id>/converted/<file>.md`.

**Proposed.** `ChunkingConfig.tabular_strategy` picks the table handling of one index. The build profiles each spreadsheet from its parse and writes `index_tables/<kb>/<index_id>.sqlite3`. A spreadsheet is a table when its `asset_path` has a tabular format. `read_document` reads `.parsed/` in the knowledge base.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/chunking/schemas.py` | `EDIT` | `~+6 −0` | `ChunkingParameters.tabular_strategy: TabularStrategy = TABLE_PROFILES`. |
| `packages/rag-sdk/src/rag_sdk/tables/schemas.py` | `EDIT` | `~+8` | `TabularStrategy` moves here from `authoring/schemas.py`. |
| `packages/rag-sdk/src/rag_sdk/chunking/routing.py` | `EDIT` | `+10 −4` | `content_kind_of(concept, strategy)`: `TABLE_PROFILE` or `TABLE_ROWS` from the format of `asset_path`. |
| `packages/rag-sdk/src/rag_sdk/chunking/factory.py` | `EDIT` | `+5 −2` | Routes `TABLE_PROFILE` and `TABLE_ROWS` to the new chunkers. |
| `packages/rag-sdk/src/rag_sdk/chunking/chunkers/table_profile.py` | `NEW` | `~+60` | `TableProfileChunker`: parse → blocks → tables → one profile chunk per table. Uses `concept.summary` as the subject. |
| `packages/rag-sdk/src/rag_sdk/chunking/chunkers/table_rows.py` | `NEW` | `~+50` | `TableRowsChunker`: one chunk per 40 rows, header repeated. |
| `packages/rag-sdk/src/rag_sdk/chunking/breadcrumbs.py` | `EDIT` | `~+6 −6` | First segment is the name of `asset_path`, else the `upload://` source. |
| `packages/rag-sdk/src/rag_sdk/tables/extraction.py` | `EDIT` | `~+15` | `tables_of_parse(parse, source_file)` from Markdown blocks. |
| `apps/server/src/rag_server/application/indexes/service.py` | `EDIT` | `+30 −2` | Index id suffix `-rows`. `_run_build` writes the index tables, then ingests. `delete_index` removes them. |
| `apps/server/src/rag_server/application/indexes/tables.py` | `NEW` | `~+70` | `write_index_tables`, `index_tables_path`, `ensure_parses` (convert again a missing parse). |
| `apps/server/src/rag_server/application/strategies/optional_agent_tools.py` | `EDIT` | `~+12 −10` | `query_table` uses the tables of the queried index. `read_document` reads `.parsed/`. |
| `packages/rag-sdk/src/rag_sdk/source_documents/readers/converted_markdown.py` | `EDIT` | `~+8 −6` | Reads `<kb>/.parsed/<asset_path>.md`. |
| `apps/server/src/rag_server/config.py` | `EDIT` | `~+2 −1` | `index_tables_directory = ./data/index_tables`. `default_tabular_strategy` stays and feeds the index builder default. |
| `apps/server/src/rag_server/application/knowledge_bases/bootstrap.py` | `EDIT` | `~+4` | The default index build also writes its tables. |

## Steps

### Unit 8 — `feat(chunking): handle spreadsheet assets per index with a table strategy`

- [ ] **1. Move `TabularStrategy` and add it to the chunking config.** Default `table_profiles`. It enters the chunking fingerprint with the other fields.
    - *Done when* an old stored `ChunkingConfig` without the field validates as `table_profiles`.
- [ ] **2. Route spreadsheets by strategy.** `content_kind_of` returns `TABLE_PROFILE` or `TABLE_ROWS` for an asset with a tabular format. Keep the `table://` check for old bundles.
    - *Done when* `budget.xlsx.md` routes to `TABLE_PROFILE` with `table_profiles`, and to `TABLE_ROWS` with `rows_as_text`.
- [ ] **3. Add the two table chunkers.** Both read `concept.body` (the parse). Neither reads a file.
    - *Done when* a parse with one 100-row table gives one profile chunk, or three row chunks.
- [ ] **4. Name the breadcrumb from the asset.** The first segment is the file name of `asset_path`.
    - *Done when* the breadcrumb of `hr/handbook.pdf.md` starts with `handbook.pdf`.

### Unit 9 — `feat(indexes): write index-scoped tables and serve parses to the agent tools`

- [ ] **5. Add the `-rows` index id suffix.** `index_id_for` appends `-rows` for `rows_as_text`. The default strategy adds nothing.
    - *Done when* every existing index id stays the same.
- [ ] **6. Write the tables in the build.** Before the ingestion, `_run_build` calls `ensure_parses`, then `write_index_tables` for `table_profiles`. Report `profiling_tables` progress.
    - *Done when* a build of a knowledge base with `budget.xlsx` creates `data/index_tables/<kb>/<index_id>.sqlite3`.
- [ ] **7. Remove the tables with the index.** `delete_index` and the batch delete remove the tables file.
    - *Done when* no tables file stays after a delete.
- [ ] **8. Point the agent tools at the new data.** `query_table` opens the tables of the queried index. `read_document` reads `.parsed/` and finds the file by `asset_path`.
    - *Done when* the agentic strategy answers a question with `query_table` on a rebuilt knowledge base.

> [!WARNING]
> Offer `query_table` only when the tables file of the queried index exists. A `rows_as_text` index has no tables.

> [!WARNING]
> Never write SQL tables into the knowledge base folder. The knowledge base is raw material. Index data lives in `index_tables_directory`.

## Changes

> [!NOTE]
> Snippets are orientative. The implementer decides the final code.

### `packages/rag-sdk/src/rag_sdk/chunking/routing.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/chunking/routing.py
+++ b/packages/rag-sdk/src/rag_sdk/chunking/routing.py
@@ -1,25 +1,31 @@
 from collections.abc import Mapping
 
 from rag_sdk.chunking.base import Chunker
 from rag_sdk.chunking.schemas import ChunkerName, ChunkingRequest, ChunkingResult, ContentKind
+from rag_sdk.conversion.formats import TABULAR_FORMATS, detect_document_format
 from rag_sdk.knowledge.schemas import ConceptDoc
-from rag_sdk.tables.schemas import table_ids_of
+from rag_sdk.tables.schemas import TabularStrategy, table_ids_of
 
 
-def content_kind_of(concept: ConceptDoc) -> ContentKind:
+def content_kind_of(concept: ConceptDoc, strategy: TabularStrategy) -> ContentKind:
+    is_tabular_asset = (
+        concept.asset_path is not None
+        and detect_document_format(concept.asset_path) in TABULAR_FORMATS
+    )
+    if is_tabular_asset:
+        return ContentKind.TABLE_PROFILE if strategy is TabularStrategy.TABLE_PROFILES else ContentKind.TABLE_ROWS
     has_table_source = bool(table_ids_of(source.resource for source in concept.sources))
     return ContentKind.TABLE_PROFILE if has_table_source else ContentKind.PROSE
 
 
 class ChunkerRouter:
-    def __init__(self, *, routes: Mapping[ContentKind, Chunker], fallback: Chunker) -> None:
+    def __init__(
+        self, *, routes: Mapping[ContentKind, Chunker], fallback: Chunker, strategy: TabularStrategy
+    ) -> None:
         self._routes = dict(routes)
         self._fallback = fallback
+        self._strategy = strategy
@@
     def chunk(self, request: ChunkingRequest) -> ChunkingResult:
-        chunker = self._routes.get(content_kind_of(request.concept), self._fallback)
+        chunker = self._routes.get(content_kind_of(request.concept, self._strategy), self._fallback)
         return chunker.chunk(request)
```

### `apps/server/src/rag_server/application/indexes/service.py`

```diff
--- a/apps/server/src/rag_server/application/indexes/service.py
+++ b/apps/server/src/rag_server/application/indexes/service.py
@@ -47,9 +47,12 @@ UNEXPECTED_BUILD_FAILURE = "index build stopped by an unexpected error; see server logs"
 BREADCRUMB_INDEX_SUFFIX = "-breadcrumb"
+ROWS_AS_TEXT_INDEX_SUFFIX = "-rows"
 
 
 def index_id_for(chunking: ChunkingConfig) -> str:
     chunker_index_id = _chunker_index_id(chunking)
+    if chunking.tabular_strategy is TabularStrategy.ROWS_AS_TEXT:
+        chunker_index_id = f"{chunker_index_id}{ROWS_AS_TEXT_INDEX_SUFFIX}"
     if chunking.include_breadcrumb:
         return f"{chunker_index_id}{BREADCRUMB_INDEX_SUFFIX}"
     return chunker_index_id
@@ -214,6 +217,15 @@ async def _run_build(build: IndexBuild, pipeline: IngestionPipeline) -> None:
     try:
+        bundle_root = build.knowledge_bases_directory / build.knowledge_base_id
+        await asyncio.to_thread(ensure_parses, bundle_root, build.converter)
+        if build.chunking.tabular_strategy is TabularStrategy.TABLE_PROFILES:
+            await asyncio.to_thread(
+                write_index_tables,
+                bundle_root,
+                index_tables_path(build.settings, build.knowledge_base_id, build.index_id),
+                progress=partial(_record_build_progress, build),
+            )
         await run_ingestion(
             pipeline,
             build.knowledge_base_id,
```

> [!DECISION]
> The tables come from the parse, not from the original. The parse of an `xlsx` already holds its sheets as Markdown tables, so the build needs no second converter run.

## Contracts

```python
# rag_sdk/tables/schemas.py
class TabularStrategy(StrEnum):
    TABLE_PROFILES = "table_profiles"
    ROWS_AS_TEXT = "rows_as_text"

# rag_sdk/chunking/schemas.py
class ContentKind(StrEnum):
    PROSE = "prose"
    TABLE_PROFILE = "table_profile"
    TABLE_ROWS = "table_rows"

class ChunkingParameters(FrozenModel):
    include_breadcrumb: bool = False
    tabular_strategy: TabularStrategy = TabularStrategy.TABLE_PROFILES

# rag_server/application/indexes/tables.py
def index_tables_path(settings: Settings, knowledge_base_id: str, index_id: str) -> Path: ...
def ensure_parses(bundle_root: Path, converter: DocumentConverter) -> int: ...   # parses written
def write_index_tables(bundle_root: Path, database: Path, *, progress: ProgressListener) -> int: ...
```

Index build progress steps (wire contract with `progress-steps.ts`): `converting`, `profiling_tables`, `chunking`, `embedding`, `linking`.

# Format-aware authoring

| | |
|---|---|
| **What changes** | Knowledge generation sends each format family to its own handler. Tabular files become table-profile concepts plus stored tables, not row concepts. |
| **Who notices** | Users who upload CSV or Excel files. Their bundle shows one `tables/<table_id>.md` concept for each table. |
| **Files** | 7 new · 3 edited · 0 deleted |
| **Depends on** | [Tables family](../01-tables-family/spec.md) |

## Today → Proposed

**Today.** All converted documents go to one bundle composer. Segmentation cuts each table into parts of 40 rows, and each part becomes a concept with a markdown table body.

**Proposed.** `FormatRoutedAuthoring` splits the documents by `FormatFamily`. When the strategy is `table_profiles`, `TableProfileAuthor` turns each tabular document into stored tables and one profile concept for each table. The composer receives only prose documents. The two results merge into one bundle.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/conversion/schemas.py` | `EDIT` | `~+5` | Add `FormatFamily` (`prose`, `tabular`). |
| `packages/rag-sdk/src/rag_sdk/conversion/formats.py` | `EDIT` | `~+12` | Add `FORMAT_FAMILIES` and `format_family_of(format)`. |
| `packages/rag-sdk/src/rag_sdk/authoring/schemas.py` | `EDIT` | `~+45` | Add `TabularStrategy`, `TableDescriberName`, `TableDescriptionRequest`, `TableDescription`, `TableAuthoringRequest`, `TableAuthoringResult`, `FormatRoutedComposition`, `PROFILING_TABLES_STEP`. |
| `packages/rag-sdk/src/rag_sdk/authoring/table_extraction.py` | `NEW` | `~+70` | `extract_tables(conversion, taken_ids)` gives `StoredTable`s and the prose blocks left over. |
| `packages/rag-sdk/src/rag_sdk/authoring/table_describers/base.py` | `NEW` | `~+35` | `TableDescriber(Component)` with the `@final describe` method. |
| `packages/rag-sdk/src/rag_sdk/authoring/table_describers/template.py` | `NEW` | `~+55` | `TemplateTableDescriber`: deterministic profile text. |
| `packages/rag-sdk/src/rag_sdk/authoring/table_describers/language_model.py` | `NEW` | `~+45` | `LanguageModelTableDescriber`: template text plus one LLM paragraph. |
| `packages/rag-sdk/src/rag_sdk/authoring/table_profiles.py` | `NEW` | `+58` | `TableProfileAuthor`: tables, profiles and concepts. |
| `packages/rag-sdk/src/rag_sdk/authoring/format_routing.py` | `NEW` | `+69` | `FormatRoutedAuthoring`: the family router and the bundle merge. |
| `packages/rag-sdk/src/rag_sdk/prompts/schemas.py` | `EDIT` | `~+1` | Add `PromptName.AUTHORING_TABLE_SUBJECT = "authoring.table_subject"`. |

## Steps

### Unit 2 — `feat(authoring): route tabular documents to table profiles`

- [ ] **1. Add the format families.** Map `CSV`, `XLS`, `XLSX` and `ODS` to `tabular`. Map every other format to `prose`.
    - *Done when* `format_family_of(DocumentFormat.XLSX)` returns `FormatFamily.TABULAR`.
- [ ] **2. Extract tables from a conversion.** Each `table` block becomes one `StoredTable`. The sheet is the text of the nearest heading above the block. For a CSV file, the sheet is `None`.
    - *Done when* `operations-workbook.xlsx` gives the tables `operations_workbook__expenses` and `operations_workbook__headcount`, and the Notes sheet stays as prose blocks.
- [ ] **3. Add the table describer port and the template describer.** The template text follows `## Contracts`.
    - *Done when* the travel CSV profile names all 7 columns and the table id.
- [ ] **4. Add `TableProfileAuthor`.** It builds one `ComposedConcept` for each table at `tables/<table_id>.md`, with an `upload://` citation and a `table://` citation.
    - *Done when* the concept frontmatter lists both sources.
- [ ] **5. Add `FormatRoutedAuthoring`.** Follow `## Changes`. It also accepts a request that has only tabular documents.
    - *Done when* a draft with only the CSV file publishes a valid bundle, and okflint reports no errors.

### Unit 3 — `feat(authoring): describe tables with an optional language model`

- [ ] **6. Add `LanguageModelTableDescriber` and its prompt.** It appends one paragraph about the subject of the table to the template text. It sets `prompt_name` and returns `usage`.
    - *Done when* the description holds the template text and one extra paragraph, and `TableAuthoringResult.usage` is not zero.

> [!WARNING]
> Keep the template text even when the LLM call fails. Return the template description and log `table_description_fallback`. A provider outage must not fail the draft. Authentication errors still propagate (AGENTS.md behaviour contract).

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/authoring/format_routing.py` (new)

```diff
--- /dev/null
+++ b/packages/rag-sdk/src/rag_sdk/authoring/format_routing.py
@@ -0,0 +1,69 @@
+from rag_sdk.authoring.base import BundleComposer
+from rag_sdk.authoring.schemas import (
+    PROFILING_TABLES_STEP,
+    ComposedBundle,
+    ComposedConcept,
+    CompositionRequest,
+    CompositionResult,
+    FormatRoutedComposition,
+    TableAuthoringRequest,
+)
+from rag_sdk.authoring.table_profiles import TableProfileAuthor
+from rag_sdk.conversion.formats import format_family_of
+from rag_sdk.conversion.schemas import ConversionResult, FormatFamily
+from rag_sdk.core.progress import ProgressListener, ProgressUpdate, ignore_progress
+
+
+class FormatRoutedAuthoring:
+    """Sends each format family to its handler, then merges the results into one bundle."""
+
+    def __init__(
+        self, *, composer: BundleComposer, table_author: TableProfileAuthor | None
+    ) -> None:
+        self._composer = composer
+        self._table_author = table_author
+
+    def compose(
+        self, request: CompositionRequest, *, progress: ProgressListener = ignore_progress
+    ) -> FormatRoutedComposition:
+        if self._table_author is None:
+            return FormatRoutedComposition(composition=self._composer.compose(request, progress=progress))
+        tabular = tuple(d for d in request.documents if _is_tabular(d))
+        prose = tuple(d for d in request.documents if not _is_tabular(d))
+        progress(ProgressUpdate(step=PROFILING_TABLES_STEP, done=0, total=len(tabular)))
+        tables = self._table_author.author(
+            TableAuthoringRequest(
+                knowledge_base_id=request.knowledge_base_id, documents=tabular
+            )
+        )
+        prose_request = request.model_copy(
+            update={"documents": (*prose, *tables.prose_remainders)}
+        )
+        composition = (
+            self._composer.compose(prose_request, progress=progress)
+            if prose_request.documents
+            else _empty_composition(request, self._composer)
+        )
+        return FormatRoutedComposition(
+            composition=composition.model_copy(
+                update={
+                    "bundle": _with_table_concepts(composition.bundle, tables.concepts),
+                    "usage": composition.usage + tables.usage,
+                }
+            ),
+            tables=tables.tables,
+        )
+
+
+def _is_tabular(conversion: ConversionResult) -> bool:
+    return format_family_of(conversion.document.format) is FormatFamily.TABULAR
+
+
+def _with_table_concepts(
+    bundle: ComposedBundle, concepts: tuple[ComposedConcept, ...]
+) -> ComposedBundle:
+    """Appends the table concepts and one root index entry for each of them."""
+    ...
+
+
+def _empty_composition(request: CompositionRequest, composer: BundleComposer) -> CompositionResult: ...
```

> [!DECISION]
> `FormatRoutedAuthoring` is not a `BundleComposer` subclass. A subclass would need its own `BundleComposerName`, and the manifest would then record the wrong composer. The prose composer keeps its name in `CompositionResult.composer`.

> [!WARNING]
> Call `BundleComposer.compose` only when prose documents exist. It raises `NoConvertibleDocumentsError` for an empty list.

### `packages/rag-sdk/src/rag_sdk/authoring/table_profiles.py` (new)

```diff
--- /dev/null
+++ b/packages/rag-sdk/src/rag_sdk/authoring/table_profiles.py
@@ -0,0 +1,58 @@
+from rag_sdk.authoring.bundle_assembly import UPLOAD_RESOURCE_SCHEME
+from rag_sdk.authoring.schemas import (
+    ComposedConcept,
+    ConceptType,
+    SourceCitation,
+    TableAuthoringRequest,
+    TableAuthoringResult,
+    TableDescriptionRequest,
+)
+from rag_sdk.authoring.table_describers.base import TableDescriber
+from rag_sdk.authoring.table_extraction import extract_tables
+from rag_sdk.core.schemas import ModelUsage
+from rag_sdk.tables.profiling import profile_table
+from rag_sdk.tables.schemas import StoredTable, TableProfile, table_resource
+
+TABLES_FOLDER = "tables"
+MAXIMUM_COLUMN_TAGS = 8
+
+
+class TableProfileAuthor:
+    def __init__(self, *, describer: TableDescriber) -> None:
+        self._describer = describer
+
+    def author(self, request: TableAuthoringRequest) -> TableAuthoringResult:
+        taken_ids: set[str] = set()
+        tables: list[StoredTable] = []
+        concepts: list[ComposedConcept] = []
+        remainders = []
+        usage = ModelUsage()
+        for conversion in request.documents:
+            extraction = extract_tables(conversion, taken_ids)
+            if extraction.prose_remainder is not None:
+                remainders.append(extraction.prose_remainder)
+            for table in extraction.tables:
+                profile = profile_table(table)
+                description = self._describer.describe(TableDescriptionRequest(profile=profile))
+                usage += description.usage
+                tables.append(table)
+                concepts.append(_table_concept(request.knowledge_base_id, profile, description.text))
+        return TableAuthoringResult(
+            tables=tuple(tables), concepts=tuple(concepts),
+            prose_remainders=tuple(remainders), usage=usage,
+        )
+
+
+def _table_concept(knowledge_base_id: str, profile: TableProfile, body: str) -> ComposedConcept:
+    return ComposedConcept(
+        path=f"{TABLES_FOLDER}/{profile.table_id}.md",
+        concept_type=ConceptType.REFERENCE,
+        title=_title(profile),
+        description=f"{profile.row_count} rows: {', '.join(c.column.label for c in profile.columns)}",
+        tags=tuple(c.column.name for c in profile.columns[:MAXIMUM_COLUMN_TAGS]),
+        sources=(
+            SourceCitation(id="src-1", resource=f"{UPLOAD_RESOURCE_SCHEME}{knowledge_base_id}/{profile.source_file}", title=profile.source_file),
+            SourceCitation(id="src-2", resource=table_resource(knowledge_base_id, profile.table_id), title=profile.table_id),
+        ),
+        body=body,
+    )
```

> [!WARNING]
> Keep the table id unique across the whole knowledge base, not only inside one file. Share `taken_ids` across all the documents of the request.

## Contracts

```python
class FormatFamily(StrEnum):  # conversion/schemas.py
    PROSE = "prose"
    TABULAR = "tabular"


def format_family_of(document_format: DocumentFormat) -> FormatFamily: ...


class TabularStrategy(StrEnum):  # authoring/schemas.py
    TABLE_PROFILES = "table_profiles"
    ROWS_AS_TEXT = "rows_as_text"


PROFILING_TABLES_STEP = "profiling_tables"  # progress step, wire contract with progress-steps.ts


class TableDescriberName(StrEnum):
    TEMPLATE = "template"
    LANGUAGE_MODEL = "language_model"


class TableDescriptionRequest(FrozenModel):
    profile: TableProfile


class TableDescription(FrozenModel):
    text: str
    usage: ModelUsage = ModelUsage()


class TableAuthoringRequest(FrozenModel):
    knowledge_base_id: str
    documents: tuple[ConversionResult, ...]


class TableAuthoringResult(FrozenModel):
    tables: tuple[StoredTable, ...]
    concepts: tuple[ComposedConcept, ...]
    prose_remainders: tuple[ConversionResult, ...]  # non-tabular sheets, as prose
    usage: ModelUsage = ModelUsage()


class FormatRoutedComposition(FrozenModel):
    composition: CompositionResult
    tables: tuple[StoredTable, ...] = ()
```

Template body of a table-profile concept (the text that is embedded):

```text
Table `operations_workbook__expenses` from operations-workbook.xlsx, sheet Expenses.
120 rows. Each row has 7 columns.

Columns:
- expense_id (Expense ID): text, 120 distinct values, for example EXP-1001
- date (Date): date, from 2026-01-05 to 2026-10-31
- employee (Employee): text, 10 values: Amara Diallo, Tomas Berg, ...
- amount_usd (Amount USD): number, from 12.40 to 1899.55, mean 951.20
- status (Status): text, 3 values: Approved, Pending, Rejected

Sample rows:
| expense_id | date | employee | city | category | amount_usd | status |
| --- | --- | --- | --- | --- | --- | --- |
| EXP-1001 | 2026-03-14 | Mira Chen | Osaka | Hotel | 412.10 | Approved |

To get exact numbers, run query_table with table_id `operations_workbook__expenses`.
```

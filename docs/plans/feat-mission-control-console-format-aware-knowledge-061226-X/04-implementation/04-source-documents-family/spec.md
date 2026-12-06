# Source documents family

| | |
|---|---|
| **What changes** | The SDK gets a `source_documents` family. Its `SourceDocumentReader` port returns the converted markdown of one original prose document. |
| **Who notices** | Nobody (internal). The `read_document` agent tool (module 05) uses it. |
| **Files** | 6 new · 1 edited · 0 deleted |
| **Depends on** | [Format-aware authoring](../02-format-aware-authoring/spec.md) (for `format_family_of`) |

## Today → Proposed

**Today.** The strategies can read a concept (`ConceptLookup`), but not an original document. The converted markdown of each upload stays in `data/knowledge_base_uploads/<kb>/converted/<file_name>.md`, and no SDK port reads it.

**Proposed.** A `SourceDocumentReader` port takes a file name and the knowledge base ids of the query. It returns the full converted markdown. For a tabular file, it raises `TabularSourceDocumentError`. The SDK never learns the server folder layout: the server injects a function that gives the folder for a knowledge base.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/source_documents/__init__.py` | `NEW` | `+0` | Package marker. |
| `packages/rag-sdk/src/rag_sdk/source_documents/schemas.py` | `NEW` | `~+25` | `SourceDocumentReaderName`, `SourceDocumentRequest`, `SourceDocumentResult`. |
| `packages/rag-sdk/src/rag_sdk/source_documents/errors.py` | `NEW` | `~+25` | `SourceDocumentError`, `SourceDocumentNotFoundError`, `TabularSourceDocumentError`. |
| `packages/rag-sdk/src/rag_sdk/source_documents/base.py` | `NEW` | `~+35` | `SourceDocumentReader(Component)` with the `@final read` method. |
| `packages/rag-sdk/src/rag_sdk/source_documents/readers/__init__.py` | `NEW` | `+0` | Package marker. |
| `packages/rag-sdk/src/rag_sdk/source_documents/readers/converted_markdown.py` | `NEW` | `+50` | `ConvertedMarkdownReader`. |
| `.importlinter` | `EDIT` | `~+1` | Add `rag_sdk.source_documents` to the sources of `ports-before-integrations`. |

## Steps

### Unit 6 — `feat(source-documents): add the source document reader family`

- [ ] **1. Add the schemas, errors and port.** Use the shapes in `## Contracts`. The base opens the span `source_documents.read`.
    - *Done when* `uv run pyright packages/rag-sdk` passes.
- [ ] **2. Add `ConvertedMarkdownReader`.** Follow `## Changes`.
    - *Done when* `q3-sales-review.pptx` returns its markdown, `travel-expenses-2026.csv` raises `TabularSourceDocumentError`, and `../upload.json` raises `SourceDocumentNotFoundError`.
- [ ] **3. Register the family in `.importlinter`.**
    - *Done when* `uv run lint-imports` passes.

> [!WARNING]
> Reject every file name that is not a plain name. The agent writes the file name, so `../../.env` must never reach the file system.

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/source_documents/readers/converted_markdown.py` (new)

```diff
--- /dev/null
+++ b/packages/rag-sdk/src/rag_sdk/source_documents/readers/converted_markdown.py
@@ -0,0 +1,50 @@
+from collections.abc import Callable
+from pathlib import Path
+from typing import ClassVar
+
+from typing_extensions import override
+
+from rag_sdk.conversion.errors import UnsupportedDocumentFormatError
+from rag_sdk.conversion.formats import detect_document_format, format_family_of
+from rag_sdk.conversion.schemas import FormatFamily
+from rag_sdk.source_documents.base import SourceDocumentReader
+from rag_sdk.source_documents.errors import (
+    SourceDocumentNotFoundError,
+    TabularSourceDocumentError,
+)
+from rag_sdk.source_documents.schemas import (
+    SourceDocumentReaderName,
+    SourceDocumentRequest,
+    SourceDocumentResult,
+)
+
+CONVERTED_SUFFIX = ".md"
+
+
+class ConvertedMarkdownReader(SourceDocumentReader):
+    name: ClassVar[SourceDocumentReaderName] = SourceDocumentReaderName.CONVERTED_MARKDOWN
+
+    def __init__(self, *, converted_directory_of: Callable[[str], Path]) -> None:
+        super().__init__()
+        self._converted_directory_of = converted_directory_of
+
+    @override
+    def _read(self, request: SourceDocumentRequest) -> SourceDocumentResult:
+        if Path(request.file_name).name != request.file_name:
+            raise SourceDocumentNotFoundError(file_name=request.file_name)
+        try:
+            document_format = detect_document_format(request.file_name)
+        except UnsupportedDocumentFormatError as error:
+            raise SourceDocumentNotFoundError(file_name=request.file_name) from error
+        if format_family_of(document_format) is FormatFamily.TABULAR:
+            raise TabularSourceDocumentError(file_name=request.file_name)
+        for knowledge_base_id in request.knowledge_base_ids:
+            converted = self._converted_directory_of(knowledge_base_id) / f"{request.file_name}{CONVERTED_SUFFIX}"
+            if converted.is_file():
+                return SourceDocumentResult(
+                    knowledge_base_id=knowledge_base_id,
+                    file_name=request.file_name,
+                    document_format=document_format,
+                    markdown=converted.read_text(encoding="utf-8"),
+                )
+        raise SourceDocumentNotFoundError(file_name=request.file_name)
```

> [!DECISION]
> The reader takes a `converted_directory_of` function, not a `Settings` object or a path layout. `rag_sdk` never imports `rag_server`, so the server owns the layout of the uploads folder.

## Contracts

```python
class SourceDocumentReaderName(StrEnum):
    CONVERTED_MARKDOWN = "converted_markdown"


class SourceDocumentRequest(FrozenModel):
    knowledge_base_ids: tuple[str, ...] = Field(min_length=1)
    file_name: str = Field(min_length=1)  # first breadcrumb segment


class SourceDocumentResult(FrozenModel):
    knowledge_base_id: str
    file_name: str
    document_format: DocumentFormat
    markdown: str


class SourceDocumentReader(Component):
    family: ClassVar[str] = "source_documents"
    name: ClassVar[SourceDocumentReaderName]

    @final
    def read(self, request: SourceDocumentRequest) -> SourceDocumentResult: ...
    @abstractmethod
    def _read(self, request: SourceDocumentRequest) -> SourceDocumentResult: ...


class TabularSourceDocumentError(SourceDocumentError):
    file_name: str  # the tool turns this into "use query_table"
```

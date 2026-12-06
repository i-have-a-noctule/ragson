# Chunk routing and breadcrumbs

| | |
|---|---|
| **What changes** | A chunker router selects a chunker for each concept kind. An optional breadcrumb line goes at the top of each chunk and into `Chunk.breadcrumb`. |
| **Who notices** | Every index on its next ingest (one re-embed). The agents read the breadcrumb in each search result. |
| **Files** | 2 new · 10 edited · 0 deleted |
| **Depends on** | [Tables family](../01-tables-family/spec.md) |

## Today → Proposed

**Today.** One chunker splits every concept. A chunk does not name its source file. `heading_path` exists only for `markdown_headings`, and it is not embedded.

**Proposed.** `ChunkerRouter` keeps each table-profile concept as one chunk and sends prose concepts to the chunker of the index. When `include_breadcrumb` is on, each chunk starts with `file › concept title › heading path`. The same text goes into the typed `breadcrumb` field.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/chunking/schemas.py` | `EDIT` | `~+12 −1` | `include_breadcrumb` on `ChunkingParameters` and `ChunkingRequest`. Add `ContentKind`. `CHUNKING_ALGORITHM_VERSION = 2`. |
| `packages/rag-sdk/src/rag_sdk/chunking/base.py` | `EDIT` | `+26 −10` | `_chunks_from_sections` adds the breadcrumb and hashes the final text. |
| `packages/rag-sdk/src/rag_sdk/chunking/breadcrumbs.py` | `NEW` | `~+30` | `breadcrumb_of(concept, heading_path)`. |
| `packages/rag-sdk/src/rag_sdk/chunking/routing.py` | `NEW` | `~+45` | `content_kind_of(concept)` and `ChunkerRouter`. |
| `packages/rag-sdk/src/rag_sdk/chunking/factory.py` | `EDIT` | `~+15` | `build_chunker_router(config, *, embedding_model, tracing)`. |
| `packages/rag-sdk/src/rag_sdk/chunks/schemas.py` | `EDIT` | `+1` | `Chunk.breadcrumb: str \| None = None`. |
| `packages/rag-sdk/src/rag_sdk/vector_stores/schemas.py` | `EDIT` | `~+2 −1` | `CURRENT_RECORD_FORMAT_VERSION = 3`. |
| `packages/rag-sdk/src/rag_sdk/vector_stores/records.py` | `EDIT` | `~+3` | Write and read the `breadcrumb` record field. |
| `packages/rag-sdk/src/rag_sdk/integrations/weaviate/vector_store.py` | `EDIT` | `~+1` | Declare the `breadcrumb` property next to `heading_path`. |
| `packages/rag-sdk/src/rag_sdk/ingestion/pipeline.py` | `EDIT` | `~+4 −3` | Use the router. Pass `include_breadcrumb` from the resolved chunking. |
| `apps/server/src/rag_server/application/ingestion/service.py` | `EDIT` | `~+3 −2` | `preview_chunking` uses the router. |
| `apps/server/src/rag_server/application/indexes/service.py` | `EDIT` | `+7` | `index_id_for` adds `-breadcrumb`. |
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | `~+8` | Regenerated: `include_breadcrumb` on every chunking config, `breadcrumb` on chunks. |

## Steps

### Unit 4 — `feat(chunking): route chunkers by content kind`

- [ ] **1. Add `ContentKind` and `content_kind_of`.** A concept is `TABLE_PROFILE` when a source resource starts with `TABLE_RESOURCE_SCHEME`. Every other concept is `PROSE`.
    - *Done when* a concept from `tables/` returns `TABLE_PROFILE`.
- [ ] **2. Add `ChunkerRouter` and `build_chunker_router`.** The router maps `TABLE_PROFILE` to `WholeDocumentChunker` and uses the index chunker as the fallback.
    - *Done when* a 40-row profile concept gives exactly one chunk with `recursive`.
- [ ] **3. Use the router in ingestion and in the preview.** Replace `build_chunker` at `ingestion/pipeline.py:196` and in `preview_chunking`.
    - *Done when* the chunking preview of a table profile shows one chunk.

### Unit 5 — `feat(chunking): add optional chunk breadcrumbs`

- [ ] **4. Add the breadcrumb option and field.** Add `include_breadcrumb` to `ChunkingParameters` and `ChunkingRequest`, and add `breadcrumb` to `Chunk`.
    - *Done when* old manifests without the field load as `include_breadcrumb=False`.
- [ ] **5. Build the breadcrumb in the chunker base.** Follow `## Changes`. Hash the final text, so that a toggle change re-embeds the chunk.
    - *Done when* a recursive chunk of `q3-sales-review.pptx` starts with `q3-sales-review.pptx › Regional results`.
- [ ] **6. Store the breadcrumb.** Add the record field, declare it in every integration that lists its fields, and bump the record format to 3.
    - *Done when* `chunk_from_record(chunk_to_record(chunk))` keeps `breadcrumb` for all five vector stores.
- [ ] **7. Bump `CHUNKING_ALGORITHM_VERSION` to 2.**
    - *Done when* the next ingest of an unchanged knowledge base does not take the "unchanged" short-circuit.
- [ ] **8. Add the `-breadcrumb` suffix to the index id.** Then run `pnpm --filter web-frontend-ui generate:api`.
    - *Done when* `recursive-1000-200-breadcrumb` and `recursive-1000-200` are two indexes of one knowledge base.

> [!WARNING]
> Search every integration for the explicit field list before you bump the version. Weaviate declares properties, and pgvector can declare columns. A missing property drops the breadcrumb without an error.

> [!WARNING]
> Expect one full re-embed for each index. Record format 3 makes the next ingest re-upsert every chunk (AGENTS.md "Data migrations").

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/chunking/base.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/chunking/base.py
+++ b/packages/rag-sdk/src/rag_sdk/chunking/base.py
@@ -46,22 +46,38 @@ def _chunks_from_sections(
 def _chunks_from_sections(
     request: ChunkingRequest, sections: Sequence[TextSection]
 ) -> tuple[Chunk, ...]:
     concept_attributes = concept_attributes_of(request.concept)
     non_empty_sections = [
         TextSection(heading_path=section.heading_path, text=section.text.strip())
         for section in sections
         if section.text.strip()
     ]
     return tuple(
-        Chunk(
-            chunk_id=f"{request.concept.path}{CHUNK_ID_SEPARATOR}{ordinal}",
-            knowledge_base_id=request.knowledge_base_id,
-            concept_path=request.concept.path,
-            ordinal=ordinal,
-            heading_path=section.heading_path,
-            text=section.text,
-            content_hash=text_content_hash(section.text),
-            concept=concept_attributes,
-        )
+        _chunk(request, concept_attributes, ordinal, section)
         for ordinal, section in enumerate(non_empty_sections)
     )
+
+
+def _chunk(
+    request: ChunkingRequest,
+    concept_attributes: ConceptAttributes,
+    ordinal: int,
+    section: TextSection,
+) -> Chunk:
+    breadcrumb = (
+        breadcrumb_of(request.concept, section.heading_path)
+        if request.include_breadcrumb
+        else None
+    )
+    text = f"{breadcrumb}{BREADCRUMB_TEXT_SEPARATOR}{section.text}" if breadcrumb else section.text
+    return Chunk(
+        chunk_id=f"{request.concept.path}{CHUNK_ID_SEPARATOR}{ordinal}",
+        knowledge_base_id=request.knowledge_base_id,
+        concept_path=request.concept.path,
+        ordinal=ordinal,
+        heading_path=section.heading_path,
+        breadcrumb=breadcrumb,
+        text=text,
+        content_hash=text_content_hash(text),
+        concept=concept_attributes,
+    )
```

> [!DECISION]
> The breadcrumb lives in the `@final` base method, not in each chunker. Every chunker, including a future one, gets it with no change.

### `packages/rag-sdk/src/rag_sdk/chunks/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/chunks/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/chunks/schemas.py
@@ -59,9 +59,10 @@ class Chunk(FrozenModel):
 class Chunk(FrozenModel):
     chunk_id: str
     knowledge_base_id: str
     concept_path: str
     ordinal: int = Field(ge=0)
     heading_path: str | None = None
+    breadcrumb: str | None = None
     text: str
     content_hash: str
     concept: ConceptAttributes = ConceptAttributes()
```

### `apps/server/src/rag_server/application/indexes/service.py`

```diff
--- a/apps/server/src/rag_server/application/indexes/service.py
+++ b/apps/server/src/rag_server/application/indexes/service.py
@@ -46,19 +46,26 @@ def index_id_for(chunking: ChunkingConfig) -> str:
 def index_id_for(chunking: ChunkingConfig) -> str:
+    base_index_id = _chunker_index_id(chunking)
+    if chunking.include_breadcrumb:
+        return f"{base_index_id}{BREADCRUMB_INDEX_SUFFIX}"
+    return base_index_id
+
+
+def _chunker_index_id(chunking: ChunkingConfig) -> str:
     match chunking:
         case WholeDocumentChunking():
             return "whole-doc"
         case FixedSizeChunking():
             return f"fixed-size-{chunking.chunk_size}-{chunking.chunk_overlap}"
         case RecursiveChunking():
             return f"recursive-{chunking.chunk_size}-{chunking.chunk_overlap}"
         case SentenceChunking():
             return f"sentence-{chunking.sentences_per_chunk}-{chunking.sentence_overlap}"
         case MarkdownHeadingsChunking():
             return f"markdown-headings-{chunking.min_section_characters}"
         case SemanticChunking():
             return (
                 f"semantic-p{chunking.breakpoint_percentile}"
                 f"-buffer{chunking.sentence_buffer_size}-max{chunking.max_chunk_characters}"
             )
         case _:
             assert_never(chunking)
```

> [!WARNING]
> Mirror `BREADCRUMB_INDEX_SUFFIX = "-breadcrumb"` in `features/knowledge-bases/model/chunkers.ts` (module 07). The UI predicts the index id before the build.

### `packages/rag-sdk/src/rag_sdk/chunking/routing.py` (new)

```python
class ContentKind(StrEnum):  # in chunking/schemas.py
    PROSE = "prose"
    TABLE_PROFILE = "table_profile"


def content_kind_of(concept: ConceptDoc) -> ContentKind:
    resources = (source.resource for source in concept.sources)
    return ContentKind.TABLE_PROFILE if table_ids_of(resources) else ContentKind.PROSE


class ChunkerRouter:
    def __init__(self, *, routes: Mapping[ContentKind, Chunker], fallback: Chunker) -> None: ...

    def chunk(self, request: ChunkingRequest) -> ChunkingResult:
        chunker = self._routes.get(content_kind_of(request.concept), self._fallback)
        return chunker.chunk(request)
```

### `packages/rag-sdk/src/rag_sdk/chunking/breadcrumbs.py` (new)

```python
BREADCRUMB_SEPARATOR = " › "
BREADCRUMB_TEXT_SEPARATOR = "\n\n"


def breadcrumb_of(concept: ConceptDoc, heading_path: str | None) -> str:
    """`file › concept title › heading › path`. Falls back to the concept path for imported bundles."""
    source_file = _upload_source_file(concept) or concept.path
    headings = heading_path.split(HEADING_PATH_SEPARATOR) if heading_path else []
    parts = [source_file, concept.title, *(h for h in headings if h != concept.title)]
    return BREADCRUMB_SEPARATOR.join(part for part in parts if part)
```

## Contracts

```python
class ChunkingParameters(FrozenModel):
    model_config = ConfigDict(frozen=True, extra="ignore")
    include_breadcrumb: bool = False


class ChunkingRequest(FrozenModel):
    knowledge_base_id: str
    concept: ConceptDoc
    include_breadcrumb: bool = False


class Chunk(FrozenModel):
    ...
    breadcrumb: str | None = None  # first segment is the source file name


BREADCRUMB_INDEX_SUFFIX = "-breadcrumb"  # server index ids, mirrored in chunkers.ts
```

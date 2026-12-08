# Lexical store port

| | |
|---|---|
| **What changes** | The SDK gets a `lexical_stores` family: one ABC, its DTOs, its errors and an in-memory fake. |
| **Who notices** | Nobody (internal). The next modules build on it. |
| **Files** | 5 new · 1 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** BM25 has no store. `BM25Retriever` fetches every chunk from the vector store and scores them in memory.

**Proposed.** `LexicalStore(ManagedClient)` is a port like `GraphStore`. It writes chunks, searches them and returns scores in [0, 1].

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/lexical_stores/__init__.py` | `NEW` | `+0` | Empty package marker, like the other families. |
| `packages/rag-sdk/src/rag_sdk/lexical_stores/base.py` | `NEW` | `+118` | The `LexicalStore` ABC with final public methods and `_`-hooks. |
| `packages/rag-sdk/src/rag_sdk/lexical_stores/schemas.py` | `NEW` | `~+70` | `LexicalStoreName`, request DTOs, `LexicalCollectionManifest`, `LexicalColumnWeights`, `LexicalMatch`. |
| `packages/rag-sdk/src/rag_sdk/lexical_stores/errors.py` | `NEW` | `~+14` | `LexicalStoreError`, `LexicalStoreOperationError`, `LexicalCollectionNotFoundError`. |
| `packages/rag-sdk/src/rag_sdk/testing/lexical_stores.py` | `NEW` | `~+90` | `FakeLexicalStore`: in-memory term-overlap scores for tests. |
| `.importlinter` | `EDIT` | `~+2` | Add `rag_sdk.lexical_stores` to `ports-before-integrations` and `vendor-sdks-confined`. |

## Steps

### Unit 1 — `feat(lexical-stores): add the lexical store port`

- [x] **1. Add the schemas and errors.** Copy the frozen DTO style of `vector_stores/schemas.py`. See Contracts.
    - *Done when* `uv run pyright packages/rag-sdk` reports no error in `lexical_stores/`.
- [x] **2. Add the `LexicalStore` base.** Make each public method `@final`. Open a span, wrap vendor errors, and call one hook.
    - *Done when* `search` returns `()` for a missing collection and scores in [0, 1].
- [x] **3. Add `FakeLexicalStore` to `rag_sdk.testing`.** Score each chunk by the count of shared lowercase words. Apply `ConceptFilter.matches` in Python.
    - *Done when* the fake builds with no abstract method left.
- [x] **4. Register the family in `.importlinter`.** Add it to both contracts as a source module.
    - *Done when* `uv run lint-imports` passes.

> [!WARNING]
> Normalize scores in the base, not in the hooks. The project rule says every score is in [0, 1], and `minimum_passage_score` depends on division by the top score.

## Changes

> [!NOTE]
> Snippets are orientative. The implementer decides the final code.

### `packages/rag-sdk/src/rag_sdk/lexical_stores/base.py` (new)

```diff
--- /dev/null
+++ b/packages/rag-sdk/src/rag_sdk/lexical_stores/base.py
@@ -0,0 +1,40 @@
+class LexicalStore(ManagedClient):
+    family: ClassVar[str] = "lexical_store"
+    name: ClassVar[LexicalStoreName]
+
+    @final
+    def upsert(self, request: LexicalUpsertRequest) -> None:
+        if not request.chunks and request.manifest is None:
+            return
+        span = self._span("upsert", request.collection, len(request.chunks))
+        with self._tracing.span(span), self._vendor_errors_wrapped("upsert", LexicalStoreOperationError):
+            self._upsert(request)
+
+    @final
+    def search(self, request: LexicalSearchRequest) -> tuple[RetrievedChunk, ...]:
+        span = self._span("search", request.collection, request.top_k)
+        with self._tracing.span(span) as observation:
+            with self._vendor_errors_wrapped("search", LexicalStoreOperationError):
+                try:
+                    matches = self._search(request)
+                except LexicalCollectionNotFoundError:
+                    return ()
+            top_score = max((match.raw_score for match in matches), default=0.0)
+            if top_score <= 0:
+                return ()
+            ranked = sorted(matches, key=lambda match: match.raw_score, reverse=True)
+            retrieved_chunks = tuple(
+                retrieved(match.chunk, score=match.raw_score / top_score)
+                for match in ranked[: request.top_k]
+                if match.raw_score > 0
+            )
+            observation.update(ObservationUpdate(metadata={"retrieved": len(retrieved_chunks)}))
+            return retrieved_chunks
+
+    # delete_chunks, delete_collection (suppress not found), describe_collection
+    # (None on not found), list_collections (sorted tuple) and copy_collection
+    # follow the VectorStore base. Each wraps vendor errors the same way.
+
+    @abstractmethod
+    def _search(self, request: LexicalSearchRequest) -> Sequence[LexicalMatch]: ...
```

> [!DECISION]
> `copy_collection` is part of the port. `_swap_default_index` copies vector collections when an index becomes the default, and the lexical collection must follow it.

### `packages/rag-sdk/src/rag_sdk/testing/lexical_stores.py` (new)

```python
class FakeLexicalStore(LexicalStore):
    name = LexicalStoreName.SQLITE_FTS5
    vendor_errors = (ConnectionError,)

    def __init__(self, *, tracing: TracingRuntime | None = None) -> None: ...
    # collections: dict[str, StoredLexicalCollection]; reachable: bool = True
```

## Contracts

```python
class LexicalStoreName(StrEnum):
    SQLITE_FTS5 = "sqlite_fts5"

DEFAULT_LEXICAL_COLUMN_WEIGHT = 1.0

class LexicalColumnWeights(FrozenModel):
    text: float = Field(default=DEFAULT_LEXICAL_COLUMN_WEIGHT, ge=0, le=10)
    heading: float = Field(default=DEFAULT_LEXICAL_COLUMN_WEIGHT, ge=0, le=10)
    title: float = Field(default=DEFAULT_LEXICAL_COLUMN_WEIGHT, ge=0, le=10)

class LexicalCollectionManifest(FrozenModel):
    last_ingested_at: datetime
    language: TextLanguage

class LexicalUpsertRequest(FrozenModel):
    collection: str
    language: TextLanguage
    chunks: tuple[Chunk, ...] = ()
    manifest: LexicalCollectionManifest | None = None

class LexicalSearchRequest(FrozenModel):
    collection: str
    query: str = Field(min_length=1)
    top_k: int = Field(gt=0)
    column_weights: LexicalColumnWeights = LexicalColumnWeights()
    concept_filter: ConceptFilter | None = None

class LexicalDeletionRequest(FrozenModel):
    collection: str
    chunk_ids: tuple[str, ...]

class LexicalCollection(FrozenModel):
    name: str
    chunk_count: int = Field(ge=0)
    manifest: LexicalCollectionManifest | None

class LexicalCopyRequest(FrozenModel):
    source: str
    target: str

class LexicalMatch(FrozenModel):
    chunk: Chunk
    raw_score: float  # higher is better; the hook converts vendor scores

# Public methods of LexicalStore (all @final):
#   upsert(LexicalUpsertRequest) -> None
#   search(LexicalSearchRequest) -> tuple[RetrievedChunk, ...]
#   delete_chunks(LexicalDeletionRequest) -> None
#   delete_collection(collection: str) -> None
#   describe_collection(collection: str) -> LexicalCollection | None
#   list_collections() -> tuple[str, ...]
#   copy_collection(LexicalCopyRequest) -> None
# Span names: lexical_store.<operation>
```

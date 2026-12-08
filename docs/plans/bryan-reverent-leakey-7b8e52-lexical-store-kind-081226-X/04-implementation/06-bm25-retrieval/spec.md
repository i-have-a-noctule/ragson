# BM25 retrieval from the lexical store

| | |
|---|---|
| **What changes** | `BM25Retriever` searches the lexical store. Contenders tune three column weights. The in-memory engine goes away. |
| **Who notices** | Experiment authors: the BM25 stage shows Text, Heading and Title weights. The latency chart shows `lexical_search`. |
| **Files** | 0 new · 12 edited · 6 deleted |
| **Depends on** | [Ingestion writes to the lexical store](../05-ingestion-writes/spec.md) |

## Today → Proposed

**Today.** BM25 fetches every chunk from the vector store, tokenizes it in Python and scores it with `rank_bm25`. Contenders tune k1, b and the scorer.

**Proposed.** BM25 sends one `search` call per knowledge base to the lexical store. Contenders tune the FTS5 weights of the text, heading and title columns.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/retrieval/retrievers/bm25.py` | `EDIT` | `+20 −79` | The retriever calls `lexical_store.search`; the tokenizer, cache and normalize code go. |
| `packages/rag-sdk/src/rag_sdk/strategies/schemas.py` | `EDIT` | `+42 −47` | Weight fields replace k1, b and scorer; retired names are dropped on read. |
| `packages/rag-sdk/src/rag_sdk/strategies/pipeline.py` | `EDIT` | `+3 −3` | The `BM25` stage lists the weight parameters. |
| `packages/rag-sdk/src/rag_sdk/core/schemas.py` | `EDIT` | `+1` | `LatencyComponent` gets `lexical_search`. |
| `packages/rag-sdk/src/rag_sdk/retrieval/schemas.py` | `EDIT` | `~−8` | Remove `LexicalIndexKey` and `DEFAULT_LEXICAL_INDEX_CACHE_ENTRIES`. |
| `apps/server/src/rag_server/application/strategies/schemas.py` | `EDIT` | `~+2` | `StrategyComponents.lexical_store: LexicalStore`. |
| `apps/server/src/rag_server/application/strategies/builders/parts.py` | `EDIT` | `+6 −14` | `hybrid_retriever` passes the store and the weights. |
| `apps/server/src/rag_server/application/strategies/factory.py` | `EDIT` | `~−4` | Remove the `lexical_index_cache` argument. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `~+2 −8` | Pass `lexical_store` to `StrategyComponents`; remove `get_lexical_index_cache`. |
| `apps/web-frontend-ui/src/features/experiments/model/stage-latency.ts` | `EDIT` | `+1` | `lexical_search: "search"`. |
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | `~+20 −20` | Regenerated. |
| `.importlinter` | `EDIT` | `~−1` | Remove `rank_bm25` from the forbidden vendor modules. |
| `packages/rag-sdk/src/rag_sdk/retrieval/lexical_index.py` | `DELETE` | `~−51` | The in-memory index and its LRU cache. |
| `packages/rag-sdk/src/rag_sdk/integrations/rank_bm25/scorers.py` | `DELETE` | `~−51` | Okapi and Plus scorers. |
| `packages/rag-sdk/src/rag_sdk/integrations/rank_bm25/__init__.py` | `DELETE` | `~−0` | Empty marker. |
| `packages/rag-sdk/src/rag_sdk/lexical/base.py` | `DELETE` | `~−35` | `LexicalScorer` and `ScoredCorpus`. |
| `packages/rag-sdk/src/rag_sdk/lexical/schemas.py` | `EDIT` | `~−14` | Keep only `TextLanguage`; remove `BM25Config` and `LexicalScorerName`. |
| `packages/rag-sdk/pyproject.toml` | `EDIT` | `~−1` | Remove `rank-bm25` with `uv remove --package rag-sdk rank-bm25`. |

## What the user sees

```text
BEFORE (BM25 stage of a contender)          AFTER
┌─────────────────────────────────┐         ┌─────────────────────────────────┐
│ BM25                            │         │ BM25                            │
│ Lexical scorer  [BM25 Okapi ▾]  │         │ Text weight     [-] 1.0 [+]     │
│ k1              [-] 1.2 [+]     │         │ Heading weight  [-] 1.0 [+]     │
│ b               [-] 0.75 [+]    │         │ Title weight    [-] 1.0 [+]     │
└─────────────────────────────────┘         └─────────────────────────────────┘
Catalog-driven: no frontend code changes for these controls
```

## Steps

### Unit 1 — `feat(retrieval): search bm25 through the lexical store`

- [x] **1. Add `lexical_search` to `LatencyComponent`.** Keep `document_fetch` and `lexical_scoring` for saved data.
    - *Done when* `pyright` accepts `measure_latency("lexical_search")`.
- [x] **2. Replace the BM25 parameters.** Remove `lexical_scorer`, `bm25_term_frequency_saturation` and `bm25_length_normalization`. Add three weight fields and a `lexical_column_weights` property.
    - *Done when* `GET /rag/strategies/parameters` lists the three weights for `hybrid_bm25`.
- [x] **3. Drop retired names on read.** Strip `RETIRED_PARAMETER_NAMES` from the raw dict in `_validated_parameters`.
    - *Done when* a saved experiment with `bm25_length_normalization` opens without a validation error.
- [x] **4. Rewrite `BM25Retriever._retrieve`.** Call `lexical_store.search` per knowledge base inside `measure_latency("lexical_search")`.
    - *Done when* a `hybrid_bm25` run returns BM25 candidates with scores in [0, 1].
- [x] **5. Wire the strategy parts.** Add `StrategyComponents.lexical_store`. Pass it and the weights in `hybrid_retriever`.
    - *Done when* `hybrid_bm25`, `hybrid_bm25_rerank`, `evidence_judge` and `agentic` run end to end.
- [x] **6. Map the latency name in the chart.** Regenerate the wire types and add `lexical_search: "search"`.
    - *Done when* the Latency by stage chart puts the BM25 time in "Database fetch and search".

### Unit 2 — `refactor(lexical): remove the in-memory bm25 engine`

- [x] **7. Delete the in-memory engine.** Remove `lexical_index.py`, `integrations/rank_bm25/`, `lexical/base.py`, `BM25Config`, `LexicalScorerName`, `LexicalIndexKey` and `get_lexical_index_cache`.
    - *Done when* `grep -rn "rank_bm25\|LexicalIndexCache\|LexicalScorer" packages apps/server/src` finds nothing.
- [x] **8. Remove the dependency and the contract entry.** Run `uv remove --package rag-sdk rank-bm25`. Remove `rank_bm25` from `.importlinter`.
    - *Done when* `make lint` passes.

> [!WARNING]
> Keep `rag_sdk/lexical/tokenization.py`, `stopwords.py` and `TextLanguage`. `evaluation/text_analysis.py` and the scikit-learn topic clusterer import them.

> [!WARNING]
> Update `apps/server/tests/conftest.py` in Unit 1. `TestHarness` builds `StrategyFactory` with `lexical_index_cache`, so the suite fails to import after step 5. Give it a `FakeLexicalStore`.

## Changes

> [!NOTE]
> Snippets are orientative. The implementer decides the final code.

### `packages/rag-sdk/src/rag_sdk/retrieval/retrievers/bm25.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/retrieval/retrievers/bm25.py
+++ b/packages/rag-sdk/src/rag_sdk/retrieval/retrievers/bm25.py
@@ -34,74 +34,15 @@
 class BM25Retriever(Retriever):
     name = RetrieverName.BM25
 
     def __init__(
         self,
         *,
-        vector_store: VectorStore,
+        lexical_store: LexicalStore,
         collection_namer: CollectionNamer,
-        lexical_index_cache: LexicalIndexCache,
-        scorer: LexicalScorer,
-        text_languages: Mapping[str, TextLanguage] | None = None,
+        column_weights: LexicalColumnWeights,
         tracing: TracingRuntime | None = None,
     ) -> None:
         super().__init__(tracing=tracing)
-        ...
+        self._lexical_store = lexical_store
+        self._collection_namer = collection_namer
+        self._column_weights = column_weights
 
     @override
     def _retrieve(self, request: RetrievalRequest) -> Ranking:
-        searches = [...]
-        with measure_latency("document_fetch"): ...
-        with measure_latency("lexical_scoring"): ...
+        with measure_latency("lexical_search"):
+            candidates = tuple(
+                chunk
+                for knowledge_base_id in request.knowledge_base_ids
+                for chunk in self._lexical_store.search(
+                    LexicalSearchRequest(
+                        collection=self._collection_namer.collection_for(
+                            knowledge_base_id, request.index_id
+                        ),
+                        query=request.query,
+                        top_k=request.top_k,
+                        column_weights=self._column_weights,
+                        concept_filter=request.concept_filter,
+                    )
+                )
+            )
         return Ranking(candidates=candidates)
```

> [!DECISION]
> Keep the class name `BM25Retriever`, `RetrieverName.BM25` and the span `retrieval.bm25`. Trace step names are a wire contract, and FTS5 still ranks with BM25.

### `packages/rag-sdk/src/rag_sdk/strategies/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/strategies/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/strategies/schemas.py
@@ -295,49 +295,44 @@ class HybridRetrievalParameters(RankedRetrievalParameters):
-    lexical_scorer: LexicalScorerName = Field(...)
-    bm25_term_frequency_saturation: float = Field(...)
-    bm25_length_normalization: float = Field(...)
+    lexical_text_weight: float = Field(
+        default=DEFAULT_LEXICAL_COLUMN_WEIGHT, ge=0, le=10,
+        title="Text weight",
+        description="How much a keyword match in the passage text counts. 0 ignores the text.",
+        json_schema_extra=parameter_guidance(recommended_range="1", sources=(SQLITE_FTS5_BM25_SOURCE,)),
+    )
+    lexical_heading_weight: float = Field(..., title="Heading weight")
+    lexical_title_weight: float = Field(..., title="Title weight")
@@ -338,6 +333,10 @@ class HybridRetrievalParameters(RankedRetrievalParameters):
-    @property
-    def bm25_config(self) -> BM25Config: ...
+    @property
+    def lexical_column_weights(self) -> LexicalColumnWeights:
+        return LexicalColumnWeights(
+            text=self.lexical_text_weight,
+            heading=self.lexical_heading_weight,
+            title=self.lexical_title_weight,
+        )
@@ -669,3 +668,6 @@
 def _validated_parameters(strategy: StrategyName, raw_parameters: object) -> StrategyParameters:
+    if isinstance(raw_parameters, dict):
+        raw_parameters = {
+            name: value for name, value in raw_parameters.items()
+            if name not in RETIRED_PARAMETER_NAMES
+        }
     try:
```

```python
# The FTS5 lexical store replaced rank_bm25; saved experiments and browser overrides still send these.
RETIRED_PARAMETER_NAMES = frozenset(
    {"lexical_scorer", "bm25_term_frequency_saturation", "bm25_length_normalization"}
)
SQLITE_FTS5_BM25_SOURCE = ParameterSource(
    label="SQLite FTS5, the bm25() function",
    url="https://www.sqlite.org/fts5.html#the_bm25_function",
)
```

### `apps/server/src/rag_server/application/strategies/builders/parts.py`

```diff
--- a/apps/server/src/rag_server/application/strategies/builders/parts.py
+++ b/apps/server/src/rag_server/application/strategies/builders/parts.py
@@ -81,11 +81,9 @@ class StrategyParts:
         lexical_retriever = BM25Retriever(
-            vector_store=self.components.vector_store,
+            lexical_store=self.components.lexical_store,
             collection_namer=self._collection_namer(),
-            lexical_index_cache=self.resources.lexical_index_cache,
-            scorer=self.lexical_scorer(
-                parameters.lexical_scorer if parameters else LexicalScorerName.BM25_OKAPI,
-                parameters.bm25_config if parameters else BM25Config(),
-            ),
-            text_languages=self.text_languages,
+            column_weights=(
+                parameters.lexical_column_weights if parameters else LexicalColumnWeights()
+            ),
             tracing=self.tracing,
         )
```

> [!DECISION]
> `StrategyParts.text_languages` stays. The FTS5 tokenizer reads the language at ingest, but other parts may still use it. Remove it in the quality gate if nothing reads it.

## Contracts

```python
# LatencyComponent adds "lexical_search" (keeps "document_fetch", "lexical_scoring").
# HybridRetrievalParameters: lexical_text_weight, lexical_heading_weight, lexical_title_weight
#   (float, 0..10, default 1.0) and the property lexical_column_weights.
# BM25 = PipelineStageSpec(id="bm25", label="BM25", kind="retrieval",
#   parameter_names=("lexical_text_weight", "lexical_heading_weight", "lexical_title_weight"))

@dataclass(frozen=True)
class StrategyComponents:
    ...
    vector_store: VectorStore
    graph_store: GraphStore | None
    lexical_store: LexicalStore
    provenance: tuple[ProviderProvenance, ...] = ()
```

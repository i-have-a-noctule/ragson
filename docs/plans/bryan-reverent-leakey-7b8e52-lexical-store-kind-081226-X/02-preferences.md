# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Equilibrado
- **Detail Level**: Neutral

## 💬 Q&A and Rationale

### 🏷️ Scope

**Q:** Which backends must the first delivery implement?
**A:** sqlite_fts5 only.
**Decision:** The lexical store kind has one type, `sqlite_fts5`. No cluster backend and no Postgres backend.
**Rejected:** All four backends; the user wants one persistent backend first.

**Q:** Which cluster product (OpenSearch or Elasticsearch)?
**A:** Neither. Only sqlite_fts5.
**Decision:** No new optional extra and no new docker service.
**Rejected:** OpenSearch and Elasticsearch; out of scope for this delivery.

**Q:** What happens to the in-memory rank_bm25 engine?
**A:** Replace it with FTS5.
**Decision:** `builtin:sqlite_fts5` is the built-in default. Delete `LexicalScorer`, `BM25Config`, `LexicalScorerName`, `LexicalIndex`, `LexicalIndexCache`, `LexicalIndexKey`, `integrations/rank_bm25` and the `rank-bm25` dependency.
**Rejected:** Keep in-memory as default or outside the kind; the user wants one engine.

### 🏷️ Text analysis

**Q:** Who turns chunk text into terms?
**A:** Native analyzers.
**Decision:** FTS5 tokenizes text and query. The SDK tokenizer stays only for evaluation and topic clustering.
**Rejected:** SDK tokenizer for every backend; the user prefers native stemming.

**Q:** How does the FTS5 tokenizer follow the language of the knowledge base?
**A:** Porter for English.
**Decision:** `english` uses `porter unicode61 remove_diacritics 2`. `spanish` and `none` use `unicode61 remove_diacritics 2`. Each collection gets its own FTS5 table, made with its language.
**Rejected:** unicode61 for all languages; lower recall for English.

### 🏷️ Contender parameters

**Q:** What happens to the per-contender BM25 parameters?
**A:** Keep only the parameters that sqlite_fts5 supports.
**Decision:** Remove `lexical_scorer`, `bm25_term_frequency_saturation` and `bm25_length_normalization`. Drop these names on read, so saved data stays valid.
**Rejected:** Report support per backend; there is only one backend.

**Q:** Which FTS5 parameters must a contender tune?
**A:** Column weights.
**Decision:** Three query-time weights: `lexical_text_weight`, `lexical_heading_weight`, `lexical_title_weight`. Default 1.0 each, bounds 0 to 10.
**Rejected:** A tokenizer choice; it needs a table rebuild.

### 🏷️ Data lifecycle

**Q:** How does a new or empty lexical store get its chunks?
**A:** Full re-ingest.
**Decision:** The lexical store keeps a manifest per collection with `last_ingested_at`. If it is missing or differs from the vector manifest, ingestion rebuilds the collection. This also repairs drift after a failed ingest.
**Rejected:** A copy from the vector store; the user accepts the re-embedding cost for one write path.

**Q:** How does the Storage screen confirm a switch of the lexical store?
**A:** Switch directly.
**Decision:** No confirm and no drawer. The switch starts the background re-index, like the graph store.
**Rejected:** `ConfirmButton` and a drawer like `DatabaseSwitchDrawer`.

**Q:** Can the lexical store be turned off?
**A:** Always on.
**Decision:** `BUILTIN_FALLBACKS` maps `LEXICAL_STORE` to `builtin:sqlite_fts5`. No new `StrategyRequirement` value.
**Rejected:** An optional kind; it makes four strategies unavailable without value.

### 🏷️ Observability

**Q:** How must an experiment record which lexical store ran it?
**A:** A new `stores_used` field.
**Decision:** `Experiment.stores_used: list[StoreProvenance]` records the vector, lexical and graph stores at start. A Stores used panel shows it next to Models used.
**Rejected:** A `ProviderProvenance` row; it joins the `connection_gates` concurrency.

**Q:** How must the latency breakdown name the FTS5 call?
**A:** A new `lexical_search` component.
**Decision:** Add `lexical_search` to `LatencyComponent`. Map it to the `search` group in `stage-latency.ts`.
**Rejected:** Reuse `lexical_scoring`; the chart then shows search time as scoring.

### 🏷️ Agent decisions (not asked)

- **Collection names**: the lexical store uses the vector collection name from `CollectionNamer`. One name maps one vector collection to one lexical collection.
- **Score normalization**: the `LexicalStore` base divides each raw score by the top score. The FTS5 hook negates `bm25()`, so higher is better.
- **Concept filter**: FTS5 filters inside SQL through a record table with the flat fields of `vector_stores/records.py`.
- **Query syntax**: the FTS5 store quotes each word of the query and joins the words with `OR`. User text never reaches FTS5 syntax.
- **Language source**: `IngestionPipeline` takes `text_language_of`, the same callable that the strategy factory uses.
- **Reindex hint**: rename `InfrastructureChange.vector_store_reindex_started` to `reindex_started`, because a lexical switch also starts it.

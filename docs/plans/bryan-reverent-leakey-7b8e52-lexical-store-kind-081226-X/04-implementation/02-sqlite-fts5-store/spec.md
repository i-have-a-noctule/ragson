# SQLite FTS5 lexical store

| | |
|---|---|
| **What changes** | The SDK gets `SqliteFts5LexicalStore`, a persistent BM25 index in one SQLite file. |
| **Who notices** | Nobody (internal). Module 03 makes it the built-in connection. |
| **Files** | 3 new · 0 edited · 0 deleted |
| **Depends on** | [Lexical store port](../01-lexical-store-port/spec.md) |

## Today → Proposed

**Today.** No lexical index survives a restart.

**Proposed.** Each collection is one FTS5 virtual table in `lexical.sqlite3`. Its tokenizer follows the language of the knowledge base.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/integrations/sqlite_fts5/__init__.py` | `NEW` | `+0` | Empty package marker. |
| `packages/rag-sdk/src/rag_sdk/integrations/sqlite_fts5/lexical_store.py` | `NEW` | `+120` | `SqliteFts5LexicalStore`: connection, hooks, MATCH query and filter SQL. |
| `packages/rag-sdk/src/rag_sdk/integrations/sqlite_fts5/schema.py` | `NEW` | `~+70` | DDL constants, tokenizer per language, table names and the query sanitizer. |

## Steps

### Unit 1 — `feat(sqlite-fts5): add the sqlite fts5 lexical store`

- [x] **1. Add the schema helpers.** Write the catalog tables, the record table and the FTS5 DDL. See Changes.
    - *Done when* the DDL runs on a `:memory:` connection with SQLite 3.27 or later.
- [x] **2. Open the connection.** Make the parent folder. Open with `check_same_thread=False`, WAL mode and one `threading.Lock` for writes.
    - *Done when* `is_reachable()` is true and `server_version()` returns `sqlite3.sqlite_version`.
- [x] **3. Implement the write hooks.** `_upsert` replaces rows by `chunk_id` and creates the FTS5 table on the first write. `_delete_chunks`, `_delete_collection` and `_copy_collection` keep both tables in step.
    - *Done when* an upsert of the same chunk twice leaves one row.
- [x] **4. Implement `_search`.** Sanitize the query, join the record table, push the concept filter into SQL and negate `bm25()`.
    - *Done when* a query with quotes, `*` or `NEAR` returns results without an FTS5 syntax error.
- [x] **5. Implement `_describe_collection` and `_list_collections`.** Read `lexical_collections`. Raise `LexicalCollectionNotFoundError` for an unknown name.
    - *Done when* `describe_collection` returns the manifest written by the last upsert.

> [!WARNING]
> Never put user text in FTS5 syntax. Extract `\w+` words, quote each word, and join the words with `OR`. An empty word list returns no match.

> [!WARNING]
> Check FTS5 at connect time. Some Python builds compile SQLite without it; raise `LexicalStoreOperationError(operation="connect")` with a clear cause.

## Changes

> [!NOTE]
> Snippets are orientative. The implementer decides the final code.

### `packages/rag-sdk/src/rag_sdk/integrations/sqlite_fts5/schema.py` (new)

```python
TOKENIZERS: Mapping[TextLanguage, str] = {
    TextLanguage.ENGLISH: "porter unicode61 remove_diacritics 2",
    TextLanguage.SPANISH: "unicode61 remove_diacritics 2",
    TextLanguage.NONE: "unicode61 remove_diacritics 2",
}

CREATE_COLLECTIONS_TABLE = """
CREATE TABLE IF NOT EXISTS lexical_collections (
    name TEXT PRIMARY KEY, table_name TEXT NOT NULL UNIQUE,
    language TEXT NOT NULL, manifest_json TEXT)"""

CREATE_RECORDS_TABLE = """
CREATE TABLE IF NOT EXISTS lexical_records (
    row_id INTEGER PRIMARY KEY, collection TEXT NOT NULL, chunk_id TEXT NOT NULL,
    concept_type TEXT, status TEXT, trust_tier TEXT, tags_json TEXT NOT NULL,
    stale_after_timestamp REAL NOT NULL, chunk_json TEXT NOT NULL,
    UNIQUE (collection, chunk_id))"""

def fts_table_for(collection: str) -> str:
    return f"lexical_fts_{short_digest(collection)}"

def create_fts_table(table_name: str, language: TextLanguage) -> str:
    return (
        f"CREATE VIRTUAL TABLE IF NOT EXISTS {table_name} USING fts5("
        f"text, heading, title, content='', tokenize='{TOKENIZERS[language]}')"
    )

def match_expression(query: str) -> str | None:
    words = WORD_PATTERN.findall(query)
    return " OR ".join(f'"{word}"' for word in words) if words else None
```

> [!DECISION]
> The FTS5 table is contentless (`content=''`), with `rowid` equal to `lexical_records.row_id`. The chunk lives once, as JSON in `lexical_records`.

### `packages/rag-sdk/src/rag_sdk/integrations/sqlite_fts5/lexical_store.py` (new)

```diff
--- /dev/null
+++ b/packages/rag-sdk/src/rag_sdk/integrations/sqlite_fts5/lexical_store.py
@@ -0,0 +1,34 @@
+class SqliteFts5LexicalStore(LexicalStore):
+    name = LexicalStoreName.SQLITE_FTS5
+    vendor_errors = (sqlite3.Error,)
+
+    def __init__(self, *, database_path: Path, tracing: TracingRuntime | None = None) -> None:
+        super().__init__(tracing=tracing)
+        ...  # mkdir, connect, PRAGMA journal_mode=WAL, verify FTS5, create catalog tables
+
+    @override
+    def _search(self, request: LexicalSearchRequest) -> Sequence[LexicalMatch]:
+        table_name = self._table_of(request.collection)  # raises LexicalCollectionNotFoundError
+        expression = match_expression(request.query)
+        if expression is None:
+            return ()
+        filter_sql, filter_values = concept_filter_sql(request.concept_filter, now=current_timestamp())
+        weights = request.column_weights
+        rows = self._connection.execute(
+            f"SELECT r.chunk_json, -bm25({table_name}, ?, ?, ?) AS score "
+            f"FROM {table_name} JOIN lexical_records r ON r.row_id = {table_name}.rowid "
+            f"WHERE {table_name} MATCH ? AND r.collection = ? {filter_sql} "
+            "ORDER BY score DESC LIMIT ?",
+            (weights.text, weights.heading, weights.title, expression,
+             request.collection, *filter_values, request.top_k),
+        ).fetchall()
+        return [
+            LexicalMatch(chunk=Chunk.model_validate_json(chunk_json), raw_score=score)
+            for chunk_json, score in rows
+        ]
+
+    @override
+    def _ping(self) -> bool:
+        return self._connection.execute("SELECT 1").fetchone() == (1,)
```

> [!DECISION]
> Columns are `text` = `chunk.text`, `heading` = `" > ".join(chunk.heading_path)`, `title` = `chunk.concept.title or ""`. The weights map one to one.

> [!WARNING]
> A contentless FTS5 table needs the `delete` command to remove a row. Run `INSERT INTO t(t, rowid, text, heading, title) VALUES('delete', ...)` with the old values before the record row goes.

## Contracts

```python
class SqliteFts5LexicalStore(LexicalStore):
    def __init__(self, *, database_path: Path, tracing: TracingRuntime | None = None) -> None: ...
# Minimum SQLite version: 3.27 (remove_diacritics 2).
# Default database path (server setting): ./data/lexical.sqlite3
```

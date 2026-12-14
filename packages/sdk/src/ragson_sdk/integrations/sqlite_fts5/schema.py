import re
from collections.abc import Mapping, Sequence

from ragson_sdk.chunks.schemas import Chunk, ConceptFilter
from ragson_sdk.lexical.schemas import TextLanguage
from ragson_sdk.vector_stores.naming import short_digest

MINIMUM_SQLITE_VERSION = (3, 27, 0)
FTS_TABLE_DIGEST_LENGTH = 16
# SQLite before 3.32 accepts at most 999 bound values in one statement.
MAXIMUM_BOUND_VALUES = 900
WORD_PATTERN = re.compile(r"\w+")
# A query of more distinct words matches nearly every passage and only slows the search.
MAXIMUM_MATCH_TERMS = 128
NO_FILTER_SQL = ""

SqlValue = str | float | int

TOKENIZERS: Mapping[TextLanguage, str] = {
    TextLanguage.ENGLISH: "porter unicode61 remove_diacritics 2",
    TextLanguage.SPANISH: "unicode61 remove_diacritics 2",
    TextLanguage.NONE: "unicode61 remove_diacritics 2",
}

CREATE_COLLECTIONS_TABLE = """
CREATE TABLE IF NOT EXISTS lexical_collections (
    name TEXT PRIMARY KEY,
    table_name TEXT NOT NULL UNIQUE,
    language TEXT NOT NULL,
    manifest_json TEXT
)"""

CREATE_RECORDS_TABLE = """
CREATE TABLE IF NOT EXISTS lexical_records (
    row_id INTEGER PRIMARY KEY,
    collection TEXT NOT NULL,
    chunk_id TEXT NOT NULL,
    concept_type TEXT,
    status TEXT NOT NULL,
    trust_tier TEXT NOT NULL,
    tags_json TEXT NOT NULL,
    stale_after_timestamp REAL NOT NULL,
    chunk_json TEXT NOT NULL,
    root_folder TEXT NOT NULL DEFAULT '',
    UNIQUE (collection, chunk_id)
)"""

RECORD_COLUMN_NAMES = "SELECT name FROM pragma_table_info('lexical_records')"
ROOT_FOLDER_COLUMN = "root_folder"
# A store created before the root folder filter gets the column, filled from each stored chunk.
ADD_ROOT_FOLDER_COLUMN = (
    "ALTER TABLE lexical_records ADD COLUMN root_folder TEXT NOT NULL DEFAULT ''"
)
BACKFILL_ROOT_FOLDER = """
UPDATE lexical_records SET root_folder = CASE
    WHEN instr(json_extract(chunk_json, '$.concept_path'), '/') > 0
    THEN substr(
        json_extract(chunk_json, '$.concept_path'),
        1,
        instr(json_extract(chunk_json, '$.concept_path'), '/') - 1
    )
    ELSE ''
END"""

UPSERT_RECORD = """
INSERT INTO lexical_records (
    collection, chunk_id, concept_type, status, trust_tier, tags_json,
    stale_after_timestamp, chunk_json, root_folder
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (collection, chunk_id) DO UPDATE SET
    concept_type = excluded.concept_type,
    status = excluded.status,
    trust_tier = excluded.trust_tier,
    tags_json = excluded.tags_json,
    stale_after_timestamp = excluded.stale_after_timestamp,
    chunk_json = excluded.chunk_json,
    root_folder = excluded.root_folder"""


def fts_table_for(collection: str) -> str:
    return f"lexical_fts_{short_digest(collection, FTS_TABLE_DIGEST_LENGTH)}"


def create_fts_table(table_name: str, language: TextLanguage) -> str:
    return (
        f"CREATE VIRTUAL TABLE IF NOT EXISTS {table_name} USING fts5("
        f"text, heading, title, content='', tokenize='{TOKENIZERS[language]}')"
    )


def insert_fts_row(table_name: str) -> str:
    return f"INSERT INTO {table_name} (rowid, text, heading, title) VALUES (?, ?, ?, ?)"


# A contentless FTS5 table removes a row only through the 'delete' command with its old values.
def delete_fts_row(table_name: str) -> str:
    return (
        f"INSERT INTO {table_name} ({table_name}, rowid, text, heading, title) "
        "VALUES ('delete', ?, ?, ?, ?)"
    )


def search_query(table_name: str, filter_sql: str) -> str:
    return (
        f"SELECT records.chunk_json, -bm25({table_name}, ?, ?, ?) AS relevance "
        f"FROM {table_name} JOIN lexical_records AS records "
        f"ON records.row_id = {table_name}.rowid "
        f"WHERE {table_name} MATCH ? AND records.collection = ?{filter_sql} "
        "ORDER BY relevance DESC LIMIT ?"
    )


def indexed_columns(chunk: Chunk) -> tuple[str, str, str]:
    return (chunk.search_text, chunk.heading_path or "", chunk.concept.title or "")


def match_expression(query: str) -> str | None:
    words = list(dict.fromkeys(WORD_PATTERN.findall(query)))[:MAXIMUM_MATCH_TERMS]
    if not words:
        return None
    return " OR ".join(f'"{word}"' for word in words)


def placeholders(count: int) -> str:
    return ", ".join("?" * count)


def batches_of_bound_values(values: Sequence[str]) -> list[Sequence[str]]:
    return [
        values[start : start + MAXIMUM_BOUND_VALUES]
        for start in range(0, len(values), MAXIMUM_BOUND_VALUES)
    ]


def concept_filter_sql(
    concept_filter: ConceptFilter | None, *, now: float
) -> tuple[str, tuple[SqlValue, ...]]:
    if concept_filter is None:
        return NO_FILTER_SQL, ()
    clauses: list[str] = []
    values: list[SqlValue] = []
    for column, allowed_values in (
        ("records.concept_type", concept_filter.concept_types),
        ("records.status", concept_filter.statuses),
        ("records.trust_tier", concept_filter.trust_tiers),
        ("records.root_folder", concept_filter.root_folders),
    ):
        if allowed_values:
            clauses.append(f"{column} IN ({placeholders(len(allowed_values))})")
            values.extend(allowed_values)
    if concept_filter.tags:
        clauses.append(
            "EXISTS (SELECT 1 FROM json_each(records.tags_json) AS tag "
            f"WHERE tag.value IN ({placeholders(len(concept_filter.tags))}))"
        )
        values.extend(concept_filter.tags)
    if concept_filter.exclude_stale:
        clauses.append("records.stale_after_timestamp > ?")
        values.append(now)
    return "".join(f" AND {clause}" for clause in clauses), tuple(values)

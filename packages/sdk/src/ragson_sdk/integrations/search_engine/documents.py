from pydantic import JsonValue

from ragson_sdk.chunks.schemas import Chunk, ConceptFilter
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.integrations.search_engine.schemas import SearchHit
from ragson_sdk.vector_stores.records import (
    CONCEPT_PATH_FIELD,
    CONCEPT_TYPE_FIELD,
    ROOT_FOLDER_FIELD,
    STALE_AFTER_TIMESTAMP_FIELD,
    STATUS_FIELD,
    TAGS_FIELD,
    TRUST_TIER_FIELD,
    allowed_values_by_field,
    filterable_fields_of,
)

VECTOR_INDEX_PREFIX = "ragson-vector-"
LEXICAL_INDEX_PREFIX = "ragson-lexical-"
CHUNK_FIELD = "chunk_json"
VECTOR_FIELD = "vector"
KEYWORD_FILTER_FIELDS = (
    CONCEPT_PATH_FIELD,
    CONCEPT_TYPE_FIELD,
    STATUS_FIELD,
    TRUST_TIER_FIELD,
    ROOT_FOLDER_FIELD,
    TAGS_FIELD,
)
STORED_CHUNK_PROPERTIES: JsonObject = {
    **{field_name: {"type": "keyword"} for field_name in KEYWORD_FILTER_FIELDS},
    STALE_AFTER_TIMESTAMP_FIELD: {"type": "double"},
    CHUNK_FIELD: {"type": "keyword", "index": False, "doc_values": False},
}


def stored_fields_of(chunk: Chunk) -> JsonObject:
    return {**filterable_fields_of(chunk), CHUNK_FIELD: chunk.model_dump_json()}


def chunk_from_hit(hit: SearchHit) -> Chunk:
    return Chunk.model_validate_json(str(hit.source[CHUNK_FIELD]))


def filter_clauses(concept_filter: ConceptFilter | None, *, now: float) -> list[JsonValue]:
    if concept_filter is None:
        return []
    clauses: list[JsonValue] = [
        {"terms": {field_name: list(allowed_values)}}
        for field_name, allowed_values in allowed_values_by_field(concept_filter).items()
    ]
    if concept_filter.exclude_stale:
        clauses.append({"range": {STALE_AFTER_TIMESTAMP_FIELD: {"gt": now}}})
    return clauses

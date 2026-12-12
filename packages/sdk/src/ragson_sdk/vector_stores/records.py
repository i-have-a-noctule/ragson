from datetime import UTC, datetime

from ragson_sdk.chunks.schemas import (
    Chunk,
    ConceptAttributes,
    ConceptFilter,
    ParentPassage,
    root_folder_of,
)
from ragson_sdk.core.schemas import FrozenModel, JsonObject

RecordFieldValue = str | int | float | bool

KNOWLEDGE_BASE_ID_FIELD = "knowledge_base_id"
CONCEPT_PATH_FIELD = "concept_path"
ROOT_FOLDER_FIELD = "root_folder"
ORDINAL_FIELD = "ordinal"
HEADING_PATH_FIELD = "heading_path"
BREADCRUMB_FIELD = "breadcrumb"
CONTENT_HASH_FIELD = "content_hash"
CONCEPT_FIELD = "concept_json"
PARENT_FIELD = "parent_json"
CONTEXT_FIELD = "context"
CONCEPT_TYPE_FIELD = "concept_type"
STATUS_FIELD = "status"
TRUST_TIER_FIELD = "trust_tier"
TAGS_FIELD = "tags"
STALE_AFTER_TIMESTAMP_FIELD = "stale_after_timestamp"
# Stores cannot compare against a missing value, so a concept that never goes stale stores
# a timestamp no query time reaches (9999-12-31T23:59:59Z).
NEVER_STALE_TIMESTAMP = 253_402_300_799.0


class StoredChunkRecord(FrozenModel):
    chunk_id: str
    text: str
    fields: dict[str, RecordFieldValue]


def chunk_to_record(chunk: Chunk) -> StoredChunkRecord:
    fields: dict[str, RecordFieldValue] = {
        KNOWLEDGE_BASE_ID_FIELD: chunk.knowledge_base_id,
        CONCEPT_PATH_FIELD: chunk.concept_path,
        ROOT_FOLDER_FIELD: root_folder_of(chunk.concept_path),
        ORDINAL_FIELD: chunk.ordinal,
        CONTENT_HASH_FIELD: chunk.content_hash,
        CONCEPT_FIELD: chunk.concept.model_dump_json(),
        STATUS_FIELD: chunk.concept.status,
        TRUST_TIER_FIELD: chunk.concept.trust_tier,
        STALE_AFTER_TIMESTAMP_FIELD: stale_after_timestamp(chunk.concept),
    }
    if chunk.heading_path is not None:
        fields[HEADING_PATH_FIELD] = chunk.heading_path
    if chunk.breadcrumb is not None:
        fields[BREADCRUMB_FIELD] = chunk.breadcrumb
    if chunk.context is not None:
        fields[CONTEXT_FIELD] = chunk.context
    if chunk.parent is not None:
        fields[PARENT_FIELD] = chunk.parent.model_dump_json()
    if chunk.concept.concept_type is not None:
        fields[CONCEPT_TYPE_FIELD] = chunk.concept.concept_type
    return StoredChunkRecord(chunk_id=chunk.chunk_id, text=chunk.text, fields=fields)


def _optional_text(field_value: RecordFieldValue | None) -> str | None:
    return None if field_value is None else str(field_value)


def _stored_parent(field_value: RecordFieldValue | None) -> ParentPassage | None:
    return None if field_value is None else ParentPassage.model_validate_json(str(field_value))


def chunk_from_record(record: StoredChunkRecord) -> Chunk:
    return Chunk(
        chunk_id=record.chunk_id,
        knowledge_base_id=str(record.fields[KNOWLEDGE_BASE_ID_FIELD]),
        concept_path=str(record.fields[CONCEPT_PATH_FIELD]),
        ordinal=int(record.fields[ORDINAL_FIELD]),
        heading_path=_optional_text(record.fields.get(HEADING_PATH_FIELD)),
        breadcrumb=_optional_text(record.fields.get(BREADCRUMB_FIELD)),
        text=record.text,
        content_hash=str(record.fields[CONTENT_HASH_FIELD]),
        concept=ConceptAttributes.model_validate_json(str(record.fields[CONCEPT_FIELD])),
        parent=_stored_parent(record.fields.get(PARENT_FIELD)),
        context=_optional_text(record.fields.get(CONTEXT_FIELD)),
    )


def filterable_fields_of(chunk: Chunk) -> JsonObject:
    concept = chunk.concept
    return {
        CONCEPT_PATH_FIELD: chunk.concept_path,
        CONCEPT_TYPE_FIELD: concept.concept_type,
        STATUS_FIELD: concept.status,
        TRUST_TIER_FIELD: concept.trust_tier,
        ROOT_FOLDER_FIELD: root_folder_of(chunk.concept_path),
        TAGS_FIELD: list(concept.tags),
        STALE_AFTER_TIMESTAMP_FIELD: stale_after_timestamp(concept),
    }


def allowed_values_by_field(concept_filter: ConceptFilter) -> dict[str, tuple[str, ...]]:
    return {
        field_name: allowed_values
        for field_name, allowed_values in (
            (CONCEPT_TYPE_FIELD, concept_filter.concept_types),
            (STATUS_FIELD, concept_filter.statuses),
            (TRUST_TIER_FIELD, concept_filter.trust_tiers),
            (ROOT_FOLDER_FIELD, concept_filter.root_folders),
            (TAGS_FIELD, concept_filter.tags),
        )
        if allowed_values
    }


def stale_after_timestamp(concept: ConceptAttributes) -> float:
    if concept.stale_after is None:
        return NEVER_STALE_TIMESTAMP
    return concept.stale_after.timestamp()


def current_timestamp() -> float:
    return datetime.now(UTC).timestamp()

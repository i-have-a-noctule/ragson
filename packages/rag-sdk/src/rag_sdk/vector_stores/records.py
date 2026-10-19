from rag_sdk.chunks.schemas import Chunk, ConceptAttributes
from rag_sdk.core.schemas import FrozenModel

RecordFieldValue = str | int | float | bool

KNOWLEDGE_BASE_ID_FIELD = "knowledge_base_id"
CONCEPT_PATH_FIELD = "concept_path"
ORDINAL_FIELD = "ordinal"
HEADING_PATH_FIELD = "heading_path"
CONTENT_HASH_FIELD = "content_hash"
CONCEPT_FIELD = "concept_json"


class StoredChunkRecord(FrozenModel):
    chunk_id: str
    text: str
    fields: dict[str, RecordFieldValue]


def chunk_to_record(chunk: Chunk) -> StoredChunkRecord:
    fields: dict[str, RecordFieldValue] = {
        KNOWLEDGE_BASE_ID_FIELD: chunk.knowledge_base_id,
        CONCEPT_PATH_FIELD: chunk.concept_path,
        ORDINAL_FIELD: chunk.ordinal,
        CONTENT_HASH_FIELD: chunk.content_hash,
        CONCEPT_FIELD: chunk.concept.model_dump_json(),
    }
    if chunk.heading_path is not None:
        fields[HEADING_PATH_FIELD] = chunk.heading_path
    return StoredChunkRecord(chunk_id=chunk.chunk_id, text=chunk.text, fields=fields)


def _optional_text(field_value: RecordFieldValue | None) -> str | None:
    return None if field_value is None else str(field_value)


def chunk_from_record(record: StoredChunkRecord) -> Chunk:
    return Chunk(
        chunk_id=record.chunk_id,
        knowledge_base_id=str(record.fields[KNOWLEDGE_BASE_ID_FIELD]),
        concept_path=str(record.fields[CONCEPT_PATH_FIELD]),
        ordinal=int(record.fields[ORDINAL_FIELD]),
        heading_path=_optional_text(record.fields.get(HEADING_PATH_FIELD)),
        text=record.text,
        content_hash=str(record.fields[CONTENT_HASH_FIELD]),
        concept=ConceptAttributes.model_validate_json(str(record.fields[CONCEPT_FIELD])),
    )

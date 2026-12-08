from rag_sdk.authoring.bundle_assembly import HEADING_PATH_SEPARATOR
from rag_sdk.authoring.schemas import (
    ComposedConcept,
    ConceptType,
    SourceCitation,
)
from rag_sdk.conversion.schemas import ConversionResult
from rag_sdk.knowledge.schemas import UPLOAD_RESOURCE_SCHEME
from rag_sdk.tables.profile_text import TABLES_FOLDER, table_title
from rag_sdk.tables.schemas import TableProfile, table_resource

MAXIMUM_COLUMN_TAGS = 8
UPLOAD_SOURCE_ID = "src-1"
TABLE_SOURCE_ID = "src-2"


def canonical_document_order(conversion: ConversionResult) -> tuple[str, str]:
    return (conversion.document.file_name, conversion.document.sha256)


def _table_sources(knowledge_base_id: str, profile: TableProfile) -> tuple[SourceCitation, ...]:
    return (
        SourceCitation(
            id=UPLOAD_SOURCE_ID,
            resource=f"{UPLOAD_RESOURCE_SCHEME}{knowledge_base_id}/{profile.source_file}",
            title=profile.source_file,
        ),
        SourceCitation(
            id=TABLE_SOURCE_ID,
            resource=table_resource(knowledge_base_id, profile.table_id),
            title=profile.table_id,
        ),
    )


def _table_body(title: str, profile: TableProfile, description: str) -> str:
    origin = HEADING_PATH_SEPARATOR.join(
        part for part in (profile.source_file, profile.sheet) if part
    )
    source_lines = (
        f"_Source: {origin}_[^{UPLOAD_SOURCE_ID}]\n_Table: {profile.table_id}_[^{TABLE_SOURCE_ID}]"
    )
    footnotes = (
        f"[^{UPLOAD_SOURCE_ID}]: {profile.source_file}\n[^{TABLE_SOURCE_ID}]: {profile.table_id}"
    )
    return "\n\n".join([f"# {title}", description, source_lines, footnotes])


def table_concept(
    knowledge_base_id: str, profile: TableProfile, description: str
) -> ComposedConcept:
    title = table_title(profile)
    column_labels = ", ".join(column.column.label for column in profile.columns)
    return ComposedConcept(
        path=f"{TABLES_FOLDER}/{profile.table_id}.md",
        concept_type=ConceptType.REFERENCE,
        title=title,
        description=f"{profile.row_count} rows: {column_labels}",
        tags=tuple(column.column.name for column in profile.columns[:MAXIMUM_COLUMN_TAGS]),
        sources=_table_sources(knowledge_base_id, profile),
        body=f"{_table_body(title, profile, description)}\n",
    )

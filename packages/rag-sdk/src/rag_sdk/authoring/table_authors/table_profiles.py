from typing import ClassVar, override

from rag_sdk.authoring.schemas import (
    ComposedConcept,
    TableAuthoringRequest,
    TableAuthoringResult,
    TableDescriptionRequest,
    TabularStrategy,
)
from rag_sdk.authoring.table_authors.base import TableAuthor
from rag_sdk.authoring.table_describers.base import TableDescriber
from rag_sdk.authoring.table_extraction import extract_tables
from rag_sdk.authoring.table_profiles import canonical_document_order, table_concept
from rag_sdk.conversion.schemas import ConversionResult
from rag_sdk.core.schemas import ModelUsage
from rag_sdk.tables.profiling import profile_table
from rag_sdk.tables.schemas import StoredTable
from rag_sdk.tracing.base import TracingRuntime


class TableProfileAuthor(TableAuthor):
    name: ClassVar[TabularStrategy] = TabularStrategy.TABLE_PROFILES

    def __init__(self, *, describer: TableDescriber, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._describer = describer

    @override
    def _author(self, request: TableAuthoringRequest) -> TableAuthoringResult:
        taken_table_ids: set[str] = set()
        tables: list[StoredTable] = []
        concepts: list[ComposedConcept] = []
        prose_remainders: list[ConversionResult] = []
        usage = ModelUsage()
        for conversion in sorted(request.documents, key=canonical_document_order):
            extraction = extract_tables(conversion, taken_table_ids)
            if extraction.prose_remainder is not None:
                prose_remainders.append(extraction.prose_remainder)
            for table in extraction.tables:
                profile = profile_table(table)
                description = self._describer.describe(TableDescriptionRequest(profile=profile))
                usage = usage.plus(description.usage)
                tables.append(table)
                concepts.append(table_concept(request.knowledge_base_id, profile, description.text))
        return TableAuthoringResult(
            tables=tuple(tables),
            concepts=tuple(concepts),
            prose_remainders=tuple(prose_remainders),
            usage=usage,
        )

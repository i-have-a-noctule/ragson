from typing import ClassVar, override

from rag_sdk.authoring.schemas import TableAuthoringRequest, TableAuthoringResult, TabularStrategy
from rag_sdk.authoring.table_authors.base import TableAuthor


class RowsAsTextAuthor(TableAuthor):
    """Keeps every table as prose, so its rows are chunked and embedded like any other text."""

    name: ClassVar[TabularStrategy] = TabularStrategy.ROWS_AS_TEXT
    extracts_tables: ClassVar[bool] = False

    @override
    def _author(self, request: TableAuthoringRequest) -> TableAuthoringResult:
        return TableAuthoringResult(tables=(), concepts=(), prose_remainders=request.documents)

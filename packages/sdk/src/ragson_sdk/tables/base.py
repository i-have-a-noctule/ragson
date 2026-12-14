from abc import abstractmethod
from typing import ClassVar, final

from ragson_sdk.core.component import Component
from ragson_sdk.tables.schemas import TableQueryRequest, TableQueryResult, TableStoreName
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest


class TableStore(Component):
    family: ClassVar[str] = "tables"
    name: ClassVar[TableStoreName]

    @final
    def query(self, request: TableQueryRequest) -> TableQueryResult:
        span = SpanRequest(
            name=self.span_name("query"),
            input=request.sql,
            metadata={
                "component": self.name,
                "knowledge_base_id": request.knowledge_base_id,
                "table_id": request.table_id,
            },
        )
        with self._tracing.span(span) as observation:
            query_result = self._query(request)
            observation.update(
                ObservationUpdate(
                    metadata={"rows": len(query_result.rows), "truncated": query_result.truncated}
                )
            )
            return query_result

    @final
    def table_ids(self, knowledge_base_id: str) -> tuple[str, ...]:
        return self._table_ids(knowledge_base_id)

    @abstractmethod
    def _query(self, request: TableQueryRequest) -> TableQueryResult: ...

    @abstractmethod
    def _table_ids(self, knowledge_base_id: str) -> tuple[str, ...]: ...

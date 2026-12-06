from abc import abstractmethod
from typing import ClassVar, final

from rag_sdk.authoring.schemas import TableDescriberName, TableDescription, TableDescriptionRequest
from rag_sdk.core.component import Component
from rag_sdk.tracing.payloads import observation_usage
from rag_sdk.tracing.schemas import ObservationUpdate, SpanRequest


class TableDescriber(Component):
    family: ClassVar[str] = "authoring"
    name: ClassVar[TableDescriberName]

    @final
    def describe(self, request: TableDescriptionRequest) -> TableDescription:
        span = SpanRequest(
            name=self.span_name("describe_table"),
            metadata={
                "component": self.name,
                "table_id": request.profile.table_id,
                "rows": request.profile.row_count,
            },
        )
        with self._tracing.span(span) as observation:
            description = self._describe(request)
            observation.update(
                ObservationUpdate(
                    metadata={"characters": len(description.text)},
                    usage=observation_usage(description.usage),
                )
            )
            return description

    @abstractmethod
    def _describe(self, request: TableDescriptionRequest) -> TableDescription: ...

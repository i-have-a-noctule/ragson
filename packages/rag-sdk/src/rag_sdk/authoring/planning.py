from abc import abstractmethod
from typing import ClassVar, final

from rag_sdk.authoring.schemas import (
    ConceptCatalogue,
    ConceptCatalogueRequest,
    ConceptPlannerName,
    FolderPlan,
    FolderPlanRequest,
)
from rag_sdk.core.component import Component
from rag_sdk.tracing.payloads import observation_usage
from rag_sdk.tracing.schemas import ObservationUpdate, SpanRequest


class ConceptPlanner(Component):
    family: ClassVar[str] = "authoring"
    name: ClassVar[ConceptPlannerName]

    @final
    def plan_folders(self, request: FolderPlanRequest) -> FolderPlan:
        span = SpanRequest(
            name=self.span_name("plan_folders"),
            metadata={"component": self.name, "units": len(request.units)},
        )
        with self._tracing.span(span) as observation:
            plan = self._plan_folders(request)
            observation.update(
                ObservationUpdate(
                    metadata={"folders": len(plan.folders)}, usage=observation_usage(plan.usage)
                )
            )
            return plan

    @final
    def catalogue(self, request: ConceptCatalogueRequest) -> ConceptCatalogue:
        span = SpanRequest(
            name=self.span_name("catalogue"),
            metadata={"component": self.name, "units": len(request.units)},
        )
        with self._tracing.span(span) as observation:
            catalogue = self._catalogue(request)
            observation.update(
                ObservationUpdate(
                    metadata={"concepts": len(catalogue.concepts)},
                    usage=observation_usage(catalogue.usage),
                )
            )
            return catalogue

    @abstractmethod
    def _plan_folders(self, request: FolderPlanRequest) -> FolderPlan: ...

    @abstractmethod
    def _catalogue(self, request: ConceptCatalogueRequest) -> ConceptCatalogue: ...

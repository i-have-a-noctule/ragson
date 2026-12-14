from abc import abstractmethod
from typing import ClassVar, final

from ragson_sdk.authoring.schemas import (
    ConceptPlannerName,
    FileCatalogue,
    FileCatalogueRequest,
    FolderPlan,
    FolderPlanRequest,
)
from ragson_sdk.core.component import Component
from ragson_sdk.tracing.payloads import observation_usage
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest


class ConceptPlanner(Component):
    family: ClassVar[str] = "authoring"
    name: ClassVar[ConceptPlannerName]

    @final
    async def plan_folders(self, request: FolderPlanRequest) -> FolderPlan:
        span = SpanRequest(
            name=self.span_name("plan_folders"),
            metadata={"component": self.name, "files": len(request.files)},
        )
        with self._tracing.span(span) as observation:
            plan = await self._plan_folders(request)
            observation.update(
                ObservationUpdate(
                    metadata={"folders": len(plan.folders)}, usage=observation_usage(plan.usage)
                )
            )
            return plan

    @final
    async def catalogue(self, request: FileCatalogueRequest) -> FileCatalogue:
        span = SpanRequest(
            name=self.span_name("catalogue"),
            metadata={"component": self.name, "files": len(request.files)},
        )
        with self._tracing.span(span) as observation:
            catalogue = await self._catalogue(request)
            observation.update(
                ObservationUpdate(
                    metadata={"files": len(catalogue.files)},
                    usage=observation_usage(catalogue.usage),
                )
            )
            return catalogue

    @abstractmethod
    async def _plan_folders(self, request: FolderPlanRequest) -> FolderPlan: ...

    @abstractmethod
    async def _catalogue(self, request: FileCatalogueRequest) -> FileCatalogue: ...

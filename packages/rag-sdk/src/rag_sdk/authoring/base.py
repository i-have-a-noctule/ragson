from abc import abstractmethod
from typing import ClassVar, final

from rag_sdk.authoring.errors import EmptyCompositionError
from rag_sdk.authoring.schemas import (
    BundleComposerName,
    CompositionRequest,
    CompositionResult,
    FileForComposition,
)
from rag_sdk.core.component import Component
from rag_sdk.core.progress import ProgressListener, ignore_progress
from rag_sdk.tracing.payloads import observation_usage
from rag_sdk.tracing.schemas import ObservationUpdate, SpanRequest


def _canonical_file_order(file: FileForComposition) -> tuple[str, str]:
    return (file.file_name, file.document.sha256)


class BundleComposer(Component):
    family: ClassVar[str] = "authoring"
    name: ClassVar[BundleComposerName]

    @final
    def compose(
        self, request: CompositionRequest, *, progress: ProgressListener = ignore_progress
    ) -> CompositionResult:
        if not request.files:
            raise EmptyCompositionError(knowledge_base_id=request.knowledge_base_id)
        canonical_request = request.model_copy(
            update={"files": tuple(sorted(request.files, key=_canonical_file_order))}
        )
        span = SpanRequest(
            name=self.span_name("compose"),
            metadata={
                "component": self.name,
                "knowledge_base_id": request.knowledge_base_id,
                "files": len(request.files),
                "files_with_text": sum(file.has_text for file in request.files),
            },
        )
        with self._tracing.span(span) as observation:
            composition = self._compose(canonical_request, progress)
            observation.update(
                ObservationUpdate(
                    metadata={
                        "assets": len(composition.bundle.assets),
                        "layout": composition.layout,
                        "folders": composition.folders,
                        "duplicates": len(composition.duplicates),
                    },
                    usage=observation_usage(composition.usage),
                )
            )
            return composition

    @abstractmethod
    def _compose(
        self, request: CompositionRequest, progress: ProgressListener
    ) -> CompositionResult: ...

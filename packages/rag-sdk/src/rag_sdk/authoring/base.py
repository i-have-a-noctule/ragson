from abc import abstractmethod
from typing import ClassVar, final

from rag_sdk.authoring.errors import NoConvertibleDocumentsError
from rag_sdk.authoring.schemas import BundleComposerName, CompositionRequest, CompositionResult
from rag_sdk.conversion.schemas import ConversionResult, ConversionStatus
from rag_sdk.core.component import Component
from rag_sdk.core.progress import ProgressListener, ignore_progress
from rag_sdk.tracing.payloads import observation_usage
from rag_sdk.tracing.schemas import ObservationUpdate, SpanRequest


def _canonical_document_order(conversion: ConversionResult) -> tuple[str, str]:
    return (conversion.document.file_name, conversion.document.sha256)


class BundleComposer(Component):
    family: ClassVar[str] = "authoring"
    name: ClassVar[BundleComposerName]

    @final
    def compose(
        self, request: CompositionRequest, *, progress: ProgressListener = ignore_progress
    ) -> CompositionResult:
        has_convertible_document = any(
            conversion.status is ConversionStatus.CONVERTED for conversion in request.documents
        )
        if not has_convertible_document:
            raise NoConvertibleDocumentsError(knowledge_base_id=request.knowledge_base_id)
        canonical_request = request.model_copy(
            update={"documents": tuple(sorted(request.documents, key=_canonical_document_order))}
        )
        span = SpanRequest(
            name=self.span_name("compose"),
            metadata={
                "component": self.name,
                "knowledge_base_id": request.knowledge_base_id,
                "documents": len(request.documents),
            },
        )
        with self._tracing.span(span) as observation:
            composition = self._compose(canonical_request, progress)
            observation.update(
                ObservationUpdate(
                    metadata={
                        "concepts": len(composition.bundle.concepts),
                        "layout": composition.layout,
                        "folders": composition.folders,
                        "merged_duplicates": composition.merged_duplicates,
                    },
                    usage=observation_usage(composition.usage),
                )
            )
            return composition

    @abstractmethod
    def _compose(
        self, request: CompositionRequest, progress: ProgressListener
    ) -> CompositionResult: ...

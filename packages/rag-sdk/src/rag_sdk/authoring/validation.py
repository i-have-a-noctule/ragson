from abc import abstractmethod
from typing import ClassVar, final

from rag_sdk.authoring.schemas import (
    BundleValidationRequest,
    BundleValidationResult,
    BundleValidatorName,
    ValidationSeverity,
)
from rag_sdk.core.component import Component
from rag_sdk.tracing.schemas import ObservationUpdate, SpanRequest


class BundleValidator(Component):
    family: ClassVar[str] = "authoring"
    name: ClassVar[BundleValidatorName]

    @final
    def validate(self, request: BundleValidationRequest) -> BundleValidationResult:
        span = SpanRequest(
            name=self.span_name("validate"),
            metadata={"component": self.name, "bundle_root": str(request.bundle_root)},
        )
        with self._tracing.span(span) as observation:
            validation = self._validate(request)
            observation.update(
                ObservationUpdate(
                    metadata={
                        "errors": sum(
                            finding.severity is ValidationSeverity.ERROR
                            for finding in validation.findings
                        ),
                        "findings": len(validation.findings),
                    }
                )
            )
            return validation

    @abstractmethod
    def _validate(self, request: BundleValidationRequest) -> BundleValidationResult: ...

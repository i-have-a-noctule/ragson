import posixpath
from abc import abstractmethod
from typing import ClassVar, final

from ragson_sdk.authoring.schemas import (
    BundleValidationRequest,
    BundleValidationResult,
    BundleValidatorName,
    ValidationFinding,
    ValidationSeverity,
)
from ragson_sdk.core.component import Component
from ragson_sdk.knowledge.okf_loader import claimed_asset_paths
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest

HIDDEN_PATH_PREFIX = "."


def _is_about_a_concept(finding: ValidationFinding, asset_paths: frozenset[str]) -> bool:
    if finding.path is None:
        return True
    is_in_hidden_folder = any(
        part.startswith(HIDDEN_PATH_PREFIX) for part in finding.path.split(posixpath.sep)
    )
    return not is_in_hidden_folder and finding.path not in asset_paths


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
            # The parse cache (`.parsed/`) and the originals are not OKF concepts: an uploaded
            # Markdown original has no frontmatter, and a parse is derived data.
            raw_validation = self._validate(request)
            asset_paths = claimed_asset_paths(request.bundle_root)
            validation = raw_validation.model_copy(
                update={
                    "findings": tuple(
                        finding
                        for finding in raw_validation.findings
                        if _is_about_a_concept(finding, asset_paths)
                    )
                }
            )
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

# pyright: reportMissingTypeStubs=false
from pathlib import Path

from okf_schema.api import validate_bundle
from typing_extensions import override

from rag_sdk.authoring.schemas import (
    BundleValidationRequest,
    BundleValidationResult,
    BundleValidatorName,
    ValidationFinding,
    ValidationSeverity,
)
from rag_sdk.authoring.validation import BundleValidator


def _bundle_relative_path(path: Path | None, bundle_root: Path) -> str | None:
    if path is None:
        return None
    resolved_path = path.resolve()
    resolved_root = bundle_root.resolve()
    if resolved_path.is_relative_to(resolved_root):
        return resolved_path.relative_to(resolved_root).as_posix()
    return str(path)


def _without_bundle_root(message: str, bundle_root: Path) -> str:
    return message.replace(f"{bundle_root.resolve()}/", "").replace(f"{bundle_root}/", "")


def _finding_sort_key(finding: ValidationFinding) -> tuple[str, str, str, str]:
    return (finding.severity.value, finding.path or "", finding.code, finding.message)


class OKFSchemaBundleValidator(BundleValidator):
    name = BundleValidatorName.OKF_SCHEMA

    @override
    def _validate(self, request: BundleValidationRequest) -> BundleValidationResult:
        report = validate_bundle(request.bundle_root)
        findings_by_severity = (
            (ValidationSeverity.ERROR, report.errors),
            (ValidationSeverity.WARNING, report.warnings),
        )
        findings = [
            ValidationFinding(
                validator=self.name,
                code=finding.code,
                severity=severity,
                message=_without_bundle_root(finding.message, request.bundle_root),
                path=_bundle_relative_path(finding.path, request.bundle_root),
            )
            for severity, severity_findings in findings_by_severity
            for finding in severity_findings
        ]
        return BundleValidationResult(
            validator=self.name, findings=tuple(sorted(findings, key=_finding_sort_key))
        )

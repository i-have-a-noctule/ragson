import subprocess
from pathlib import Path
from typing import override

from pydantic import BaseModel, ConfigDict, TypeAdapter, ValidationError

from ragson_sdk.authoring.errors import BundleValidatorUnavailableError
from ragson_sdk.authoring.schemas import (
    BundleValidationRequest,
    BundleValidationResult,
    BundleValidatorName,
    ValidationFinding,
    ValidationSeverity,
)
from ragson_sdk.authoring.validation import BundleValidator
from ragson_sdk.tracing.base import TracingRuntime

DEFAULT_TIMEOUT_SECONDS = 120.0
OKFLINT_ERROR_SEVERITY = "error"
MANIFEST_ERROR_EXIT_CODE = 2
EMPTY_OKFLINT_REPORT = "[]"


class OKFLintDiagnostic(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    code: str
    severity: str
    file: str
    message: str


OKFLINT_REPORT_ADAPTER = TypeAdapter(list[OKFLintDiagnostic])


def _bundle_relative_path(file: str, bundle_root: Path, working_directory: Path) -> str:
    candidate = (working_directory / file).resolve()
    resolved_root = bundle_root.resolve()
    if candidate.is_relative_to(resolved_root):
        return candidate.relative_to(resolved_root).as_posix()
    return file


class OKFLintBundleValidator(BundleValidator):
    name = BundleValidatorName.OKFLINT

    def __init__(
        self,
        *,
        executable: Path,
        timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._executable = executable
        self._timeout_seconds = timeout_seconds

    @override
    def _validate(self, request: BundleValidationRequest) -> BundleValidationResult:
        if request.manifest_path is None:
            raise BundleValidatorUnavailableError(
                validator=self.name, reason="okflint needs a manifest path"
            )
        working_directory = request.manifest_path.parent
        diagnostics = self._diagnostics(request.manifest_path, working_directory)
        findings = tuple(
            ValidationFinding(
                validator=self.name,
                code=diagnostic.code,
                severity=(
                    ValidationSeverity.ERROR
                    if diagnostic.severity == OKFLINT_ERROR_SEVERITY
                    else ValidationSeverity.WARNING
                ),
                message=diagnostic.message,
                path=_bundle_relative_path(diagnostic.file, request.bundle_root, working_directory),
            )
            for diagnostic in diagnostics
        )
        return BundleValidationResult(validator=self.name, findings=findings)

    def _diagnostics(self, manifest_path: Path, working_directory: Path) -> list[OKFLintDiagnostic]:
        try:
            completed = subprocess.run(
                [str(self._executable), "validate", "--manifest", manifest_path.name, "--json"],
                cwd=working_directory,
                capture_output=True,
                text=True,
                timeout=self._timeout_seconds,
                check=False,
            )
        except subprocess.TimeoutExpired as error:
            raise BundleValidatorUnavailableError(
                validator=self.name, reason=f"timed out after {self._timeout_seconds:g}s"
            ) from error
        except OSError as error:
            raise BundleValidatorUnavailableError(validator=self.name, reason=str(error)) from error
        if completed.returncode == MANIFEST_ERROR_EXIT_CODE:
            raise BundleValidatorUnavailableError(
                validator=self.name, reason=completed.stderr.strip() or "manifest error"
            )
        try:
            return OKFLINT_REPORT_ADAPTER.validate_json(completed.stdout or EMPTY_OKFLINT_REPORT)
        except ValidationError as error:
            raise BundleValidatorUnavailableError(
                validator=self.name, reason="okflint returned unreadable JSON"
            ) from error

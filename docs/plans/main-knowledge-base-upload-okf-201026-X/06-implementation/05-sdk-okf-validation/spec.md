# SDK OKF Validation Integration Implementation

## Overview

`OKFSchemaBundleValidator` wraps `okf_schema.api.validate_bundle` in-process and maps its `Report` to `BundleValidationResult`.

## Files to Modify/Create

- `S/integrations/okf_schema/__init__.py` (new, empty)
- `S/integrations/okf_schema/bundle_validator.py` (new): `OKFSchemaBundleValidator(BundleValidator)`, with `name = BundleValidatorName.OKF_SCHEMA`

## Implementation Guidelines

Orientative:

```python
from okf_schema.api import validate_bundle

class OKFSchemaBundleValidator(BundleValidator):
    name = BundleValidatorName.OKF_SCHEMA

    @override
    def _validate(self, request: BundleValidationRequest) -> BundleValidationResult:
        report = validate_bundle(request.bundle_root)
        findings = (
            *(_finding_of(f, ValidationSeverity.ERROR, request.bundle_root) for f in report.errors),
            *(_finding_of(f, ValidationSeverity.WARNING, request.bundle_root) for f in report.warnings),
        )
        return BundleValidationResult(validator=self.name,
                                      findings=tuple(sorted(findings, key=_finding_sort_key)))

def _finding_of(finding, severity, root) -> ValidationFinding:
    path = finding.path.resolve().relative_to(root.resolve()).as_posix() if finding.path else None
    return ValidationFinding(validator=BundleValidatorName.OKF_SCHEMA, code=finding.code,
                             severity=severity, message=finding.message, path=path)
```

- `validate_bundle` raises `FileNotFoundError` / `NotADirectoryError` for a missing root. That can only come from a server bug, so let it propagate.
- Keep the call non-strict. The server blocks on `ERROR` severity only, which is the user's choice.
- `_finding_sort_key = (severity, path or "", code, message)`, so the report order is deterministic.
- `finding.path` may be absolute or relative to the CWD. Resolve it before calling `relative_to`, and fall back to `str(path)` if it is outside the root.

## Dependencies

- Module 01 (`okf-validation` extra).
- Module 03 port `S/authoring/validation.py`.

## Integration Notes

- The server always runs this validator. The okflint validator (module 03) runs only when `shutil.which("okflint")` resolves.
- `validators_run` in `KnowledgeBaseDraft` gets `okf_schema` (and `okflint` when it runs) appended.

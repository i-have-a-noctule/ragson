from collections.abc import Awaitable, Callable, Sequence
from pathlib import Path

from ragson_sdk.authoring.asset_writer import write_asset_bundle
from ragson_sdk.authoring.errors import BundleValidatorUnavailableError
from ragson_sdk.authoring.file_preparation import files_for_composition
from ragson_sdk.authoring.okflint_manifest import okflint_manifest_yaml
from ragson_sdk.authoring.schemas import (
    DRAFT_STEP_WRITING,
    BundleComposerName,
    BundleValidationRequest,
    BundleValidatorName,
    ComposedLogEntry,
    CompositionRequest,
    CompositionResult,
    DuplicatePair,
    ValidationFinding,
    ValidationSeverity,
)
from ragson_sdk.authoring.validation import BundleValidator
from ragson_sdk.conversion.errors import DocumentParseFailedError, UnreadablePdfError
from ragson_sdk.conversion.results import failed_conversion
from ragson_sdk.conversion.schemas import (
    LIMITATION_MESSAGES,
    ConversionResult,
    ConversionStatus,
    DocumentConverterName,
    SourceDocument,
)
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.progress import ProgressListener, ProgressUpdate
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.application.knowledge_base_drafts.bundle_tree import bundle_tree
from ragson_server.application.knowledge_base_drafts.factory import build_bundle_composer
from ragson_server.application.knowledge_base_drafts.organisers import ComposerModels
from ragson_server.application.knowledge_base_drafts.schemas import (
    DRAFT_BUNDLE_DIRECTORY_NAME,
    DRAFT_STEP_CONVERTING,
    DRAFT_STEP_VALIDATING,
    DUPLICATE_FILE_FINDING_CODE,
    DraftFileOutcome,
    DraftSources,
    DraftTreeEntry,
    KnowledgeBaseDraft,
    KnowledgeBaseUploadPaths,
    UploadedDocument,
)
from ragson_server.config import Settings
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

ConvertDocument = Callable[[SourceDocument], Awaitable[ConversionResult]]

TEXT_ENCODING = "utf-8"
SINGLE_STEP_TOTAL = 1
VALIDATOR_UNAVAILABLE_CODE = "validator_unavailable"


def _source_document(document: UploadedDocument, stored_original: Path) -> SourceDocument:
    return SourceDocument(
        file_name=document.file_name,
        path=stored_original,
        format=document.format,
        sha256=document.sha256,
        size_bytes=document.size_bytes,
    )


def _duplicate_conversion(document: SourceDocument, original_name: str) -> ConversionResult:
    return ConversionResult(
        document=document,
        status=ConversionStatus.SKIPPED,
        converter=DocumentConverterName.ROUTING,
        error=f"duplicate of {original_name}",
    )


def _file_outcome(
    conversion: ConversionResult, *, is_new: bool, duplicate_of: str | None
) -> DraftFileOutcome:
    document = conversion.document
    limitation = conversion.limitation
    return DraftFileOutcome(
        file_name=document.file_name,
        format=document.format,
        size_bytes=document.size_bytes,
        sha256=document.sha256,
        status=conversion.status,
        limitation=limitation,
        limitation_message=LIMITATION_MESSAGES[limitation] if limitation else None,
        error=conversion.error,
        duplicate_of=duplicate_of,
        is_new=is_new,
    )


def _log_unconverted(conversion: ConversionResult) -> None:
    if conversion.status is ConversionStatus.CONVERTED:
        return
    logger.info(
        "document_conversion_skipped",
        file_name=conversion.document.file_name,
        status=conversion.status.value,
        limitation=conversion.limitation.value if conversion.limitation else None,
        error=conversion.error,
    )


def stored_original(
    document: UploadedDocument, paths: KnowledgeBaseUploadPaths, published_bundle: Path
) -> Path:
    published_original = (
        published_bundle / document.asset_path if document.asset_path is not None else None
    )
    if published_original is not None and published_original.is_file():
        return published_original
    return paths.legacy_originals / document.file_name


async def _converted_or_failed(
    convert: ConvertDocument, document: SourceDocument
) -> ConversionResult:
    try:
        return await convert(document)
    except DocumentParseFailedError as error:
        return failed_conversion(document, DocumentConverterName.ROUTING, error.reason)
    except UnreadablePdfError as error:
        return failed_conversion(document, DocumentConverterName.ROUTING, str(error))


async def convert_documents(
    convert: ConvertDocument,
    paths: KnowledgeBaseUploadPaths,
    sources: DraftSources,
    published_bundle: Path,
    progress: ProgressListener,
) -> tuple[list[ConversionResult], list[DraftFileOutcome]]:
    """Convert every file; the conversions leave out exact duplicates, the outcomes keep them."""
    documents = [
        *(
            (_source_document(document, stored_original(document, paths, published_bundle)), False)
            for document in sources.existing
        ),
        *(
            (_source_document(document, paths.draft_originals / document.file_name), True)
            for document in sources.new
        ),
    ]
    file_name_by_digest: dict[str, str] = {}
    conversions: list[ConversionResult] = []
    outcomes: list[DraftFileOutcome] = []
    progress(ProgressUpdate(step=DRAFT_STEP_CONVERTING, done=0, total=len(documents)))
    for document, is_new in documents:
        original_name = file_name_by_digest.setdefault(document.sha256, document.file_name)
        is_duplicate = original_name != document.file_name
        conversion = (
            _duplicate_conversion(document, original_name)
            if is_duplicate
            else await _converted_or_failed(convert, document)
        )
        if not is_duplicate:
            conversions.append(conversion)
        outcomes.append(
            _file_outcome(
                conversion, is_new=is_new, duplicate_of=original_name if is_duplicate else None
            )
        )
        _log_unconverted(conversion)
        progress(
            ProgressUpdate(step=DRAFT_STEP_CONVERTING, done=len(outcomes), total=len(documents))
        )
    return conversions, outcomes


def write_okflint_manifest(paths: KnowledgeBaseUploadPaths) -> None:
    paths.draft_okflint_manifest.write_text(
        okflint_manifest_yaml(DRAFT_BUNDLE_DIRECTORY_NAME), encoding=TEXT_ENCODING
    )


async def compose_bundle(
    draft: KnowledgeBaseDraft,
    paths: KnowledgeBaseUploadPaths,
    conversions: Sequence[ConversionResult],
    previous_log: tuple[ComposedLogEntry, ...],
    *,
    composer_name: BundleComposerName,
    models: ComposerModels,
    settings: Settings,
    tracing: TracingRuntime,
    progress: ProgressListener,
) -> tuple[CompositionResult, list[DraftTreeEntry]]:
    composer = build_bundle_composer(
        composer_name, models=models, settings=settings, tracing=tracing
    )
    composition = await composer.compose(
        CompositionRequest(
            knowledge_base_id=draft.knowledge_base_id,
            title=draft.title,
            files=files_for_composition(conversions),
            generated_at=draft.started_at,
            previous_log=previous_log,
        ),
        progress=progress,
    )
    asset_path_of_file = {entry.source_file_name: entry.path for entry in composition.bundle.assets}
    progress(ProgressUpdate(step=DRAFT_STEP_WRITING, done=0, total=SINGLE_STEP_TOTAL))
    await run_blocking(
        BlockingPool.FILES_AND_CPU,
        write_asset_bundle,
        composition.bundle,
        paths.draft_bundle,
        originals={
            asset_path_of_file[conversion.document.file_name]: conversion.document.path
            for conversion in conversions
        },
        parses={
            asset_path_of_file[conversion.document.file_name]: conversion.markdown
            for conversion in conversions
            if conversion.status is ConversionStatus.CONVERTED and conversion.markdown.strip()
        },
        generated_at=draft.started_at,
        composer=composer_name,
    )
    progress(
        ProgressUpdate(step=DRAFT_STEP_WRITING, done=SINGLE_STEP_TOTAL, total=SINGLE_STEP_TOTAL)
    )
    write_okflint_manifest(paths)
    tree = await run_blocking(
        BlockingPool.FILES_AND_CPU, bundle_tree, draft.knowledge_base_id, paths.draft_bundle
    )
    return composition, tree


def with_asset_paths(
    outcomes: list[DraftFileOutcome], composition: CompositionResult
) -> list[DraftFileOutcome]:
    asset_path_of_file = {entry.source_file_name: entry.path for entry in composition.bundle.assets}
    return [
        outcome.model_copy(update={"asset_path": asset_path_of_file.get(outcome.file_name)})
        for outcome in outcomes
    ]


def duplicate_findings(duplicates: Sequence[DuplicatePair]) -> list[ValidationFinding]:
    return [
        ValidationFinding(
            validator=BundleValidatorName.ORGANISER,
            code=DUPLICATE_FILE_FINDING_CODE,
            severity=ValidationSeverity.WARNING,
            message=(
                f"{pair.duplicate} looks like a duplicate of {pair.kept}. "
                "Both files are kept; remove one if it is not needed."
            ),
            path=pair.duplicate,
        )
        for pair in duplicates
    ]


def _finding_sort_key(finding: ValidationFinding) -> tuple[str, str, str, str, str]:
    return (
        finding.severity.value,
        finding.validator.value,
        finding.path or "",
        finding.code,
        finding.message,
    )


def _unavailable_validator_finding(
    validator: BundleValidator, error: BundleValidatorUnavailableError
) -> ValidationFinding:
    logger.warning("bundle_validator_unavailable", validator=validator.name, error=str(error))
    return ValidationFinding(
        validator=validator.name,
        code=VALIDATOR_UNAVAILABLE_CODE,
        severity=ValidationSeverity.WARNING,
        message=str(error),
    )


def validate_bundle(
    validators: Sequence[BundleValidator],
    paths: KnowledgeBaseUploadPaths,
    progress: ProgressListener,
) -> tuple[list[ValidationFinding], list[BundleValidatorName]]:
    request = BundleValidationRequest(
        bundle_root=paths.draft_bundle, manifest_path=paths.draft_okflint_manifest
    )
    findings: list[ValidationFinding] = []
    validators_run: list[BundleValidatorName] = []
    progress(ProgressUpdate(step=DRAFT_STEP_VALIDATING, done=0, total=len(validators)))
    for position, validator in enumerate(validators, start=1):
        try:
            validation = validator.validate(request)
        except BundleValidatorUnavailableError as error:
            findings.append(_unavailable_validator_finding(validator, error))
        else:
            findings.extend(validation.findings)
            validators_run.append(validator.name)
        progress(ProgressUpdate(step=DRAFT_STEP_VALIDATING, done=position, total=len(validators)))
    return sorted(findings, key=_finding_sort_key), validators_run

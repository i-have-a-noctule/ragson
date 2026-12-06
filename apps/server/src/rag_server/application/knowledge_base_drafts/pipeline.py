from collections.abc import Sequence
from pathlib import Path

from rag_sdk.authoring.errors import BundleValidatorUnavailableError
from rag_sdk.authoring.format_routing import FormatRoutedAuthoring
from rag_sdk.authoring.okf_writer import INDEX_FILE_NAME, LOG_FILE_NAME, LOG_TITLE, write_okf_bundle
from rag_sdk.authoring.okflint_manifest import okflint_manifest_yaml
from rag_sdk.authoring.schemas import (
    BundleComposerName,
    BundleValidationRequest,
    BundleValidatorName,
    ComposedBundle,
    ComposedLogEntry,
    CompositionRequest,
    CompositionResult,
    TabularStrategy,
    ValidationFinding,
    ValidationSeverity,
)
from rag_sdk.authoring.validation import BundleValidator
from rag_sdk.conversion.base import DocumentConverter
from rag_sdk.conversion.schemas import (
    LIMITATION_MESSAGES,
    ConversionRequest,
    ConversionResult,
    ConversionStatus,
    DocumentConverterName,
    SourceDocument,
)
from rag_sdk.core.progress import ProgressListener, ProgressUpdate
from rag_sdk.tables.writing import write_tables
from rag_sdk.tracing.base import TracingRuntime
from rag_server.application.knowledge_base_drafts.factory import (
    build_bundle_composer,
    build_table_profile_author,
)
from rag_server.application.knowledge_base_drafts.organisers import ComposerModels
from rag_server.application.knowledge_base_drafts.schemas import (
    DRAFT_BUNDLE_DIRECTORY_NAME,
    DRAFT_STEP_CONVERTING,
    DRAFT_STEP_VALIDATING,
    DraftFileOutcome,
    DraftSources,
    DraftTreeEntry,
    KnowledgeBaseDraft,
    KnowledgeBaseUploadPaths,
    UploadedDocument,
)
from rag_server.config import Settings
from rag_server.logging_config import get_logger

logger = get_logger(__name__)

CONVERTED_MARKDOWN_SUFFIX = ".md"
TEXT_ENCODING = "utf-8"
VALIDATOR_UNAVAILABLE_CODE = "validator_unavailable"


def _source_document(document: UploadedDocument, directory: Path) -> SourceDocument:
    return SourceDocument(
        file_name=document.file_name,
        path=directory / document.file_name,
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


def _record_conversion(paths: KnowledgeBaseUploadPaths, conversion: ConversionResult) -> None:
    if conversion.status is ConversionStatus.CONVERTED:
        converted_path = paths.draft_converted / (
            f"{conversion.document.file_name}{CONVERTED_MARKDOWN_SUFFIX}"
        )
        converted_path.write_text(conversion.markdown, encoding=TEXT_ENCODING)
        return
    logger.info(
        "document_conversion_skipped",
        file_name=conversion.document.file_name,
        status=conversion.status.value,
        limitation=conversion.limitation.value if conversion.limitation else None,
        error=conversion.error,
    )


def convert_documents(
    converter: DocumentConverter,
    paths: KnowledgeBaseUploadPaths,
    sources: DraftSources,
    progress: ProgressListener,
) -> tuple[list[ConversionResult], list[DraftFileOutcome]]:
    documents = [
        *((_source_document(document, paths.originals), False) for document in sources.existing),
        *((_source_document(document, paths.draft_originals), True) for document in sources.new),
    ]
    file_name_by_digest: dict[str, str] = {}
    conversions: list[ConversionResult] = []
    outcomes: list[DraftFileOutcome] = []
    paths.draft_converted.mkdir(parents=True, exist_ok=True)
    progress(ProgressUpdate(step=DRAFT_STEP_CONVERTING, done=0, total=len(documents)))
    for document, is_new in documents:
        original_name = file_name_by_digest.setdefault(document.sha256, document.file_name)
        is_duplicate = original_name != document.file_name
        conversion = (
            _duplicate_conversion(document, original_name)
            if is_duplicate
            else converter.convert(ConversionRequest(document=document))
        )
        conversions.append(conversion)
        outcomes.append(
            _file_outcome(
                conversion, is_new=is_new, duplicate_of=original_name if is_duplicate else None
            )
        )
        _record_conversion(paths, conversion)
        progress(
            ProgressUpdate(step=DRAFT_STEP_CONVERTING, done=len(conversions), total=len(documents))
        )
    return conversions, outcomes


def _tree_entry(relative_path: str, bundle: ComposedBundle, bundle_root: Path) -> DraftTreeEntry:
    characters = len((bundle_root / relative_path).read_text(encoding=TEXT_ENCODING))
    if relative_path == LOG_FILE_NAME:
        return DraftTreeEntry(
            path=relative_path, kind="log", title=LOG_TITLE, characters=characters
        )
    concepts_by_path = {concept.path: concept for concept in bundle.concepts}
    concept = concepts_by_path.get(relative_path)
    if concept is not None:
        return DraftTreeEntry(
            path=relative_path,
            kind="concept",
            title=concept.title,
            concept_type=concept.concept_type,
            characters=characters,
        )
    directory = relative_path.removesuffix(INDEX_FILE_NAME).rstrip("/")
    index_title = next(index.title for index in bundle.indexes if index.directory == directory)
    return DraftTreeEntry(
        path=relative_path, kind="index", title=index_title, characters=characters
    )


def write_okflint_manifest(paths: KnowledgeBaseUploadPaths) -> None:
    paths.draft_okflint_manifest.write_text(
        okflint_manifest_yaml(DRAFT_BUNDLE_DIRECTORY_NAME), encoding=TEXT_ENCODING
    )


def compose_bundle(
    draft: KnowledgeBaseDraft,
    paths: KnowledgeBaseUploadPaths,
    conversions: Sequence[ConversionResult],
    previous_log: tuple[ComposedLogEntry, ...],
    *,
    composer_name: BundleComposerName,
    tabular_strategy: TabularStrategy,
    models: ComposerModels,
    settings: Settings,
    tracing: TracingRuntime,
    progress: ProgressListener,
) -> tuple[CompositionResult, list[DraftTreeEntry], tuple[str, ...]]:
    authoring = FormatRoutedAuthoring(
        composer=build_bundle_composer(
            composer_name, models=models, settings=settings, tracing=tracing
        ),
        table_author=build_table_profile_author(tabular_strategy, models=models, tracing=tracing),
    )
    routed = authoring.compose(
        CompositionRequest(
            knowledge_base_id=draft.knowledge_base_id,
            title=draft.title,
            documents=tuple(conversions),
            generated_at=draft.started_at,
            previous_log=previous_log,
        ),
        progress=progress,
    )
    composition = routed.composition
    paths.draft_tables_database.unlink(missing_ok=True)
    if routed.tables:
        write_tables(paths.draft_tables_database, routed.tables)
    written_paths = write_okf_bundle(
        composition.bundle,
        paths.draft_bundle,
        generated_at=draft.started_at,
        composer=composer_name,
    )
    write_okflint_manifest(paths)
    tree = [
        _tree_entry(relative_path, composition.bundle, paths.draft_bundle)
        for relative_path in written_paths
    ]
    return composition, tree, routed.tables_kept_as_text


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

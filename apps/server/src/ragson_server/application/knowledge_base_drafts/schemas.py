from datetime import datetime
from enum import StrEnum
from pathlib import Path
from typing import Literal, Protocol

from pydantic import BaseModel, Field, model_validator

from ragson_sdk.authoring.schemas import (
    BundleComposerName,
    BundleLayout,
    BundleValidatorName,
    ComposedLogEntry,
    ConceptType,
    ValidationFinding,
)
from ragson_sdk.conversion.schemas import ConversionLimitation, ConversionStatus, DocumentFormat
from ragson_sdk.core.progress import ProgressUpdate
from ragson_sdk.core.schemas import FrozenModel, ModelUsage
from ragson_sdk.ingestion.index_options import DocumentParserName
from ragson_sdk.lexical.schemas import TextLanguage
from ragson_sdk.tables.schemas import TabularStrategy
from ragson_server.application.providers.role_schemas import ProviderSelection

UPLOAD_MANIFEST_FILE_NAME = "upload.json"
OKFLINT_MANIFEST_FILE_NAME = "okflint-manifest.yaml"
DRAFT_BUNDLE_DIRECTORY_NAME = "bundle"
DRAFT_STEP_CONVERTING = "converting"
RETIRED_MANIFEST_FIELDS = frozenset({"tabular_strategy"})
DRAFT_STEP_VALIDATING = "validating"
DUPLICATE_FILE_FINDING_CODE = "duplicate_file"
DRAFT_BUNDLE_ARCHIVE_NAME = "bundle.zip"
TABLES_DATABASE_FILE_NAME = "tables.sqlite3"

DraftTreeEntryKind = Literal["asset", "concept", "index", "log"]
UploadSource = Literal["documents", "okf_bundle", "benchmark"]
BENCHMARK_UPLOAD_SOURCE: UploadSource = "benchmark"
BUNDLE_SOURCES: frozenset[UploadSource] = frozenset({"okf_bundle", BENCHMARK_UPLOAD_SOURCE})


class DraftStatus(StrEnum):
    PENDING = "pending"
    CONVERTING = "converting"
    COMPOSING = "composing"
    VALIDATING = "validating"
    READY = "ready"
    PUBLISHING = "publishing"
    PUBLISHED = "published"
    FAILED = "failed"


ACTIVE_DRAFT_STATUSES = frozenset(
    {
        DraftStatus.PENDING,
        DraftStatus.CONVERTING,
        DraftStatus.COMPOSING,
        DraftStatus.VALIDATING,
        DraftStatus.PUBLISHING,
    }
)


class DraftMode(StrEnum):
    CREATE = "create"
    ADD_DOCUMENTS = "add_documents"
    IMPORT_BUNDLE = "import_bundle"


class DraftOrganiser(FrozenModel):
    composer: BundleComposerName
    embedding_model: str | None = None
    language_model: ProviderSelection | None = None


class DraftOrganiserInfo(FrozenModel):
    composer: BundleComposerName
    available: bool
    unavailable_reason: str | None = None
    needs_model_download: bool = False
    model: str | None = None
    connection_id: str | None = None


class UploadedFileStream(Protocol):
    @property
    def filename(self) -> str | None: ...

    async def read(self, size: int = -1) -> bytes: ...


class UploadedDocument(FrozenModel):
    file_name: str = Field(min_length=1)
    format: DocumentFormat
    sha256: str = Field(min_length=1)
    size_bytes: int = Field(ge=0)
    # None in a manifest written before the originals moved into the knowledge base (CER-88).
    asset_path: str | None = None


class StoredUpload(FrozenModel):
    size_bytes: int = Field(ge=0)
    sha256: str


class DraftFileOutcome(BaseModel):
    file_name: str
    format: DocumentFormat
    size_bytes: int
    sha256: str
    status: ConversionStatus
    limitation: ConversionLimitation | None = None
    limitation_message: str | None = None
    error: str | None = None
    duplicate_of: str | None = None
    asset_path: str | None = None
    is_new: bool


class FileRouteName(StrEnum):
    DOCUMENTS = "documents"
    TABLES = "tables"
    IMAGES = "images"


class FileRoute(FrozenModel):
    name: FileRouteName
    extensions: tuple[str, ...]


class FileHandling(FrozenModel):
    routes: tuple[FileRoute, ...]
    tabular_strategies: tuple[TabularStrategy, ...]
    default_tabular_strategy: TabularStrategy


class DraftTreeEntry(BaseModel):
    path: str
    kind: DraftTreeEntryKind
    title: str
    concept_type: ConceptType | None = None
    format: DocumentFormat | None = None
    size_bytes: int | None = None
    parsed: bool = True
    characters: int


class KnowledgeBaseDraft(BaseModel):
    knowledge_base_id: str
    title: str
    mode: DraftMode
    composer: BundleComposerName | None
    # None reads each file with the text parser of its format.
    parser: DocumentParserName | None = None
    parser_model: str | None = None
    embedding_model: str | None = None
    language_model: ProviderSelection | None = None
    status: DraftStatus = DraftStatus.PENDING
    files: list[DraftFileOutcome] = []
    tree: list[DraftTreeEntry] = []
    findings: list[ValidationFinding] = []
    validators_run: list[BundleValidatorName] = []
    log: list[ComposedLogEntry] = []
    layout: BundleLayout | None = None
    usage: ModelUsage = ModelUsage()
    ignored_files: list[str] = []
    progress: ProgressUpdate | None = None
    error: str | None = None
    started_at: datetime
    finished_at: datetime | None = None


class UploadManifest(FrozenModel):
    knowledge_base_id: str
    title: str
    description: str | None = None
    source: UploadSource = "documents"
    composer: BundleComposerName | None
    parser: DocumentParserName | None = None
    parser_model: str | None = None
    text_language: TextLanguage = TextLanguage.ENGLISH
    embedding_model: str | None = None
    language_model: ProviderSelection | None = None
    created_at: datetime
    updated_at: datetime
    documents: tuple[UploadedDocument, ...]
    log: tuple[ComposedLogEntry, ...]
    # True only for the knowledge bases that ship in examples/.
    preloaded: bool = False

    # The table strategy moved to the index build (CER-88); manifests written before keep the key.
    @model_validator(mode="before")
    @classmethod
    def _without_retired_fields(cls, raw_manifest: object) -> object:
        if isinstance(raw_manifest, dict):
            return {
                key: value
                for key, value in raw_manifest.items()
                if key not in RETIRED_MANIFEST_FIELDS
            }
        return raw_manifest


class DraftFileContent(FrozenModel):
    path: str
    content: str
    preview: str | None = None


class DraftSources(FrozenModel):
    existing: tuple[UploadedDocument, ...]
    new: tuple[UploadedDocument, ...]


class KnowledgeBaseUploadPaths(FrozenModel):
    root: Path

    @property
    def manifest(self) -> Path:
        return self.root / UPLOAD_MANIFEST_FILE_NAME

    @property
    def legacy_originals(self) -> Path:
        return self.root / "originals"

    @property
    def converted(self) -> Path:
        return self.root / "converted"

    @property
    def draft(self) -> Path:
        return self.root / "draft"

    @property
    def tables_database(self) -> Path:
        return self.root / TABLES_DATABASE_FILE_NAME

    @property
    def draft_originals(self) -> Path:
        return self.draft / "originals"

    @property
    def draft_bundle(self) -> Path:
        return self.draft / DRAFT_BUNDLE_DIRECTORY_NAME

    @property
    def draft_bundle_archive(self) -> Path:
        return self.draft / DRAFT_BUNDLE_ARCHIVE_NAME

    @property
    def draft_okflint_manifest(self) -> Path:
        return self.draft / OKFLINT_MANIFEST_FILE_NAME

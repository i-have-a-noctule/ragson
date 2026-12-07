from datetime import datetime
from enum import StrEnum
from pathlib import Path
from typing import Literal, Protocol

from pydantic import BaseModel, Field

from rag_sdk.authoring.schemas import (
    BundleComposerName,
    BundleLayout,
    BundleValidatorName,
    ComposedLogEntry,
    ConceptType,
    TabularStrategy,
    ValidationFinding,
)
from rag_sdk.conversion.schemas import ConversionLimitation, ConversionStatus, DocumentFormat
from rag_sdk.core.progress import ProgressUpdate
from rag_sdk.core.schemas import FrozenModel, ModelUsage
from rag_sdk.lexical.schemas import TextLanguage
from rag_server.application.providers.role_schemas import ProviderSelection

UPLOAD_MANIFEST_FILE_NAME = "upload.json"
OKFLINT_MANIFEST_FILE_NAME = "okflint-manifest.yaml"
DRAFT_BUNDLE_DIRECTORY_NAME = "bundle"
DRAFT_STEP_CONVERTING = "converting"
DRAFT_STEP_VALIDATING = "validating"
DRAFT_BUNDLE_ARCHIVE_NAME = "bundle.zip"
TABLES_DATABASE_FILE_NAME = "tables.sqlite3"
DEFAULT_TABULAR_STRATEGY = TabularStrategy.TABLE_PROFILES

DraftTreeEntryKind = Literal["concept", "index", "log"]
UploadSource = Literal["documents", "okf_bundle"]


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


TABLE_KEPT_AS_TEXT_NOTE = (
    "Kept as text: a table needs a header row with at least 2 names and 1 data row."
)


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
    table_note: str | None = None
    tables: list[str] = []
    concepts: int = 0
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
    characters: int


class KnowledgeBaseDraft(BaseModel):
    knowledge_base_id: str
    title: str
    mode: DraftMode
    composer: BundleComposerName | None
    tabular_strategy: TabularStrategy | None = None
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
    tabular_strategy: TabularStrategy = DEFAULT_TABULAR_STRATEGY
    text_language: TextLanguage = TextLanguage.ENGLISH
    embedding_model: str | None = None
    language_model: ProviderSelection | None = None
    created_at: datetime
    updated_at: datetime
    documents: tuple[UploadedDocument, ...]
    log: tuple[ComposedLogEntry, ...]


class DraftFileContent(FrozenModel):
    path: str
    content: str


class DraftSources(FrozenModel):
    existing: tuple[UploadedDocument, ...]
    new: tuple[UploadedDocument, ...]


class KnowledgeBaseUploadPaths(FrozenModel):
    root: Path

    @property
    def manifest(self) -> Path:
        return self.root / UPLOAD_MANIFEST_FILE_NAME

    @property
    def originals(self) -> Path:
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
    def draft_tables_database(self) -> Path:
        return self.draft / TABLES_DATABASE_FILE_NAME

    @property
    def draft_originals(self) -> Path:
        return self.draft / "originals"

    @property
    def draft_converted(self) -> Path:
        return self.draft / "converted"

    @property
    def draft_bundle(self) -> Path:
        return self.draft / DRAFT_BUNDLE_DIRECTORY_NAME

    @property
    def draft_bundle_archive(self) -> Path:
        return self.draft / DRAFT_BUNDLE_ARCHIVE_NAME

    @property
    def draft_okflint_manifest(self) -> Path:
        return self.draft / OKFLINT_MANIFEST_FILE_NAME

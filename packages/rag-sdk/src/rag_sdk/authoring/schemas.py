from datetime import date, datetime
from enum import StrEnum
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from rag_sdk.conversion.schemas import SourceDocument
from rag_sdk.core.schemas import FrozenModel, ModelUsage, Score

OKF_VERSION = "0.3"
LEGACY_OKF_VERSION = "0.2"
DRAFT_STEP_WRITING = "writing"

COMPOSITION_STEP_CLUSTERING = "clustering"
COMPOSITION_STEP_PLANNING_FOLDERS = "planning_folders"
COMPOSITION_STEP_CATALOGUING = "cataloguing"

BundleLayout = Literal["topic_clusters", "flat", "agent_folders"]


class BundleComposerName(StrEnum):
    HYBRID_TOPIC = "hybrid_topic"
    SEMANTIC_TOPIC = "semantic_topic"
    AGENTIC = "agentic"


class TabularStrategy(StrEnum):
    TABLE_PROFILES = "table_profiles"
    ROWS_AS_TEXT = "rows_as_text"


class ConceptType(StrEnum):
    CONCEPT = "concept"
    GUIDE = "guide"
    REFERENCE = "reference"


class BundleValidatorName(StrEnum):
    OKF_SCHEMA = "okf_schema"
    OKFLINT = "okflint"
    ORGANISER = "organiser"


class ConceptPlannerName(StrEnum):
    AGENT = "agent"


class TopicClustererName(StrEnum):
    SCIKIT_LEARN = "scikit_learn"
    SCIKIT_LEARN_EMBEDDING = "scikit_learn_embedding"


class HybridTopicComposerConfig(FrozenModel):
    max_files: int = Field(default=2000, ge=1)
    clustering_text_characters: int = Field(default=20_000, ge=500)
    min_files_for_clustering: int = Field(default=6, ge=2)
    cluster_distance_threshold: float = Field(default=0.85, gt=0, lt=2)
    min_silhouette: float = 0.05
    max_files_per_folder: int = Field(default=25, ge=5)
    max_folder_depth: int = Field(default=2, ge=1, le=3)
    duplicate_similarity: float = Field(default=0.95, gt=0, le=1)
    related_links_per_file: int = Field(default=3, ge=0, le=10)
    min_related_similarity: float = Field(default=0.2, ge=0, le=1)
    folder_name_terms: int = Field(default=2, ge=1, le=4)
    tags_per_file: int = Field(default=5, ge=0, le=10)


# Sentence embeddings put unrelated documents far closer than TF-IDF does, so semantic clustering
# needs a tighter cut and a higher bar for Related links.
SEMANTIC_TOPIC_COMPOSER_CONFIG = HybridTopicComposerConfig(
    cluster_distance_threshold=0.65, min_related_similarity=0.4
)


class AgenticComposerConfig(FrozenModel):
    max_files: int = Field(default=400, ge=1)
    files_per_batch: int = Field(default=20, ge=1, le=100)
    max_folders: int = Field(default=12, ge=1, le=40)
    planning_excerpt_characters: int = Field(default=160, ge=0)
    batch_excerpt_characters: int = Field(default=700, ge=50)
    tags_per_file: int = Field(default=5, ge=0, le=10)
    related_links_per_file: int = Field(default=3, ge=0, le=10)


class FileForComposition(FrozenModel):
    file_name: str = Field(min_length=1)
    document: SourceDocument
    title: str | None = None
    text: str = ""
    has_text: bool


class ComposedLogEntry(FrozenModel):
    day: date
    lines: tuple[str, ...]


class AssetEntry(FrozenModel):
    path: str = Field(min_length=1)
    source_file_name: str = Field(min_length=1)
    concept_type: ConceptType
    title: str = Field(min_length=1)
    description: str
    tags: tuple[str, ...] = ()
    summary: str | None = None
    related: tuple[str, ...] = ()
    parsed: bool


class AssetFolder(FrozenModel):
    directory: str
    title: str = Field(min_length=1)
    intro: str = ""


class AssetBundle(FrozenModel):
    knowledge_base_id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    description: str | None = None
    okf_version: Literal["0.3"] = OKF_VERSION
    assets: tuple[AssetEntry, ...]
    folders: tuple[AssetFolder, ...]
    log: tuple[ComposedLogEntry, ...]


class DuplicatePair(FrozenModel):
    kept: str
    duplicate: str
    similarity: Score | None = None


class CompositionRequest(FrozenModel):
    knowledge_base_id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    files: tuple[FileForComposition, ...]
    generated_at: datetime
    previous_log: tuple[ComposedLogEntry, ...] = ()


class CompositionResult(FrozenModel):
    bundle: AssetBundle
    composer: BundleComposerName
    layout: BundleLayout
    folders: int = Field(ge=0)
    duplicates: tuple[DuplicatePair, ...] = ()
    usage: ModelUsage = ModelUsage()


class TopicDocument(FrozenModel):
    key: str
    title: str
    text: str


class TopicClusteringRequest(FrozenModel):
    documents: tuple[TopicDocument, ...] = Field(min_length=1)
    distance_threshold: float = Field(gt=0)
    top_terms: int = Field(ge=1)


class TopicClusteringResult(FrozenModel):
    labels: tuple[int, ...]
    cluster_terms: tuple[tuple[str, ...], ...]
    document_terms: tuple[tuple[str, ...], ...]
    similarities: tuple[tuple[Score, ...], ...]
    silhouette: float | None

    @property
    def cluster_count(self) -> int:
        return len(self.cluster_terms)


class TopicFolder(FrozenModel):
    path: str
    title: str
    description: str
    file_indices: tuple[int, ...]
    subfolders: tuple["TopicFolder", ...] = ()


class ValidationSeverity(StrEnum):
    ERROR = "error"
    WARNING = "warning"


class ValidationFinding(FrozenModel):
    validator: BundleValidatorName
    code: str
    severity: ValidationSeverity
    message: str
    path: str | None = None


class BundleValidationRequest(FrozenModel):
    bundle_root: Path
    manifest_path: Path | None = None


class BundleValidationResult(FrozenModel):
    validator: BundleValidatorName
    findings: tuple[ValidationFinding, ...]

    @property
    def is_conformant(self) -> bool:
        return all(finding.severity is not ValidationSeverity.ERROR for finding in self.findings)


class FileForPrompt(FrozenModel):
    file_id: str
    file_name: str
    title: str
    excerpt: str


class FileReference(FrozenModel):
    file_id: str
    title: str


class FolderForPrompt(FrozenModel):
    folder_id: str
    title: str
    description: str


class FolderPlanRequest(FrozenModel):
    knowledge_base_title: str
    max_folders: int = Field(ge=1)
    files: tuple[FileForPrompt, ...]


class FileCatalogueRequest(FrozenModel):
    folders: tuple[FolderForPrompt, ...]
    catalogue: tuple[FileReference, ...]
    files: tuple[FileForPrompt, ...]
    tags_per_file: int = Field(ge=0)
    related_links_per_file: int = Field(ge=0)


# Parsed from language model output, so unknown keys are ignored instead of rejected.
class AgentFolderProposal(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    description: str = ""
    intro: str = ""


class AgentFileProposal(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore", populate_by_name=True)

    id: str = Field(min_length=1)
    folder: str = ""
    title: str = ""
    description: str = ""
    tags: tuple[str, ...] = ()
    concept_type: str = Field(default="", alias="type")
    summary: str = ""
    related: tuple[str, ...] = ()
    duplicate_of: str | None = None


class FolderPlan(FrozenModel):
    folders: tuple[AgentFolderProposal, ...]
    usage: ModelUsage = ModelUsage()


class FileCatalogue(FrozenModel):
    files: tuple[AgentFileProposal, ...]
    usage: ModelUsage = ModelUsage()

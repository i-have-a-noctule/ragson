from datetime import date, datetime
from enum import StrEnum
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from rag_sdk.conversion.schemas import ConversionResult, DocumentBlock, SourceDocument
from rag_sdk.core.schemas import FrozenModel, ModelUsage, Score
from rag_sdk.tables.schemas import StoredTable, TableProfile

OKF_VERSION = "0.3"
LEGACY_OKF_VERSION = "0.2"
DRAFT_STEP_WRITING = "writing"

COMPOSITION_STEP_SEGMENTING = "segmenting"
COMPOSITION_STEP_CLUSTERING = "clustering"
COMPOSITION_STEP_PLANNING_FOLDERS = "planning_folders"
COMPOSITION_STEP_CATALOGUING = "cataloguing"
COMPOSITION_STEP_ASSEMBLING = "assembling"
PROFILING_TABLES_STEP = "profiling_tables"

BundleLayout = Literal["topic_clusters", "heading_tree", "agent_folders", "table_profiles"]


class BundleComposerName(StrEnum):
    HYBRID_TOPIC = "hybrid_topic"
    SEMANTIC_TOPIC = "semantic_topic"
    AGENTIC = "agentic"


class TabularStrategy(StrEnum):
    TABLE_PROFILES = "table_profiles"
    ROWS_AS_TEXT = "rows_as_text"


class TableDescriberName(StrEnum):
    TEMPLATE = "template"
    LANGUAGE_MODEL = "language_model"


class ConceptType(StrEnum):
    CONCEPT = "concept"
    GUIDE = "guide"
    REFERENCE = "reference"


class BundleValidatorName(StrEnum):
    OKF_SCHEMA = "okf_schema"
    OKFLINT = "okflint"


class ConceptPlannerName(StrEnum):
    AGENT = "agent"


class TopicClustererName(StrEnum):
    SCIKIT_LEARN = "scikit_learn"
    SCIKIT_LEARN_EMBEDDING = "scikit_learn_embedding"


class HybridTopicComposerConfig(FrozenModel):
    max_unit_characters: int = Field(default=4000, ge=500)
    min_unit_characters: int = Field(default=300, ge=0)
    max_table_rows_per_unit: int = Field(default=40, ge=5)
    min_units_for_clustering: int = Field(default=6, ge=2)
    cluster_distance_threshold: float = Field(default=0.85, gt=0, lt=2)
    min_silhouette: float = 0.05
    max_concepts_per_folder: int = Field(default=25, ge=5)
    max_folder_depth: int = Field(default=2, ge=1, le=3)
    duplicate_similarity: float = Field(default=0.95, gt=0, le=1)
    related_links_per_concept: int = Field(default=3, ge=0, le=10)
    min_related_similarity: float = Field(default=0.2, ge=0, le=1)
    folder_name_terms: int = Field(default=2, ge=1, le=4)
    tags_per_concept: int = Field(default=5, ge=0, le=10)


# Sentence embeddings put unrelated sections far closer than TF-IDF does, so semantic clustering
# needs a tighter cut and a higher bar for Related links.
SEMANTIC_TOPIC_COMPOSER_CONFIG = HybridTopicComposerConfig(
    cluster_distance_threshold=0.65, min_related_similarity=0.4
)


class AgenticComposerConfig(FrozenModel):
    segmentation: HybridTopicComposerConfig = HybridTopicComposerConfig()
    max_units: int = Field(default=400, ge=1)
    units_per_batch: int = Field(default=20, ge=1, le=100)
    max_folders: int = Field(default=12, ge=1, le=40)
    planning_excerpt_characters: int = Field(default=160, ge=0)
    batch_excerpt_characters: int = Field(default=700, ge=50)
    tags_per_concept: int = Field(default=5, ge=0, le=10)
    related_links_per_concept: int = Field(default=3, ge=0, le=10)


class HeadingSection(FrozenModel):
    title: str
    heading_path: tuple[str, ...]
    blocks: tuple[DocumentBlock, ...]
    children: tuple["HeadingSection", ...] = ()


class KnowledgeUnit(FrozenModel):
    key: str
    document: SourceDocument
    document_title: str
    heading_path: tuple[str, ...]
    title: str
    blocks: tuple[DocumentBlock, ...]
    characters: int = Field(ge=0)

    @property
    def parent_path(self) -> tuple[str, ...]:
        return self.heading_path[:-1]


class SourceCitation(FrozenModel):
    id: str
    resource: str
    title: str


class ComposedConcept(FrozenModel):
    path: str
    concept_type: ConceptType
    title: str
    description: str
    tags: tuple[str, ...]
    sources: tuple[SourceCitation, ...]
    body: str


class ComposedIndexEntry(FrozenModel):
    title: str
    link: str
    description: str


class ComposedIndex(FrozenModel):
    directory: str
    title: str
    body_intro: str
    entries: tuple[ComposedIndexEntry, ...]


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


class ComposedBundle(FrozenModel):
    knowledge_base_id: str
    title: str
    okf_version: Literal["0.2"] = LEGACY_OKF_VERSION
    concepts: tuple[ComposedConcept, ...]
    indexes: tuple[ComposedIndex, ...]
    log: tuple[ComposedLogEntry, ...]


class CompositionRequest(FrozenModel):
    knowledge_base_id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    documents: tuple[ConversionResult, ...]
    generated_at: datetime
    previous_log: tuple[ComposedLogEntry, ...] = ()


class CompositionResult(FrozenModel):
    bundle: ComposedBundle
    composer: BundleComposerName
    layout: BundleLayout
    units: int = Field(ge=0)
    folders: int = Field(ge=0)
    merged_duplicates: int = Field(ge=0)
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
    unit_indices: tuple[int, ...]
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


class UnitForPrompt(FrozenModel):
    unit_id: str
    title: str
    document_title: str
    heading_path: tuple[str, ...]
    excerpt: str


class UnitReference(FrozenModel):
    unit_id: str
    title: str


class FolderForPrompt(FrozenModel):
    folder_id: str
    title: str
    description: str


class FolderPlanRequest(FrozenModel):
    knowledge_base_title: str
    max_folders: int = Field(ge=1)
    units: tuple[UnitForPrompt, ...]


class ConceptCatalogueRequest(FrozenModel):
    folders: tuple[FolderForPrompt, ...]
    catalogue: tuple[UnitReference, ...]
    units: tuple[UnitForPrompt, ...]
    tags_per_concept: int = Field(ge=0)
    related_links_per_concept: int = Field(ge=0)


# Parsed from language model output, so unknown keys are ignored instead of rejected.
class AgentFolderProposal(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    description: str = ""


class AgentConceptProposal(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore", populate_by_name=True)

    id: str = Field(min_length=1)
    folder: str = ""
    title: str = ""
    description: str = ""
    tags: tuple[str, ...] = ()
    concept_type: str = Field(default="", alias="type")
    related: tuple[str, ...] = ()
    duplicate_of: str | None = None


class FolderPlan(FrozenModel):
    folders: tuple[AgentFolderProposal, ...]
    usage: ModelUsage = ModelUsage()


class ConceptCatalogue(FrozenModel):
    concepts: tuple[AgentConceptProposal, ...]
    usage: ModelUsage = ModelUsage()


class TableExtraction(FrozenModel):
    tables: tuple[StoredTable, ...]
    prose_remainder: ConversionResult | None


class TableDescriptionRequest(FrozenModel):
    profile: TableProfile


class TableDescription(FrozenModel):
    text: str
    usage: ModelUsage = ModelUsage()


class TableAuthoringRequest(FrozenModel):
    knowledge_base_id: str = Field(min_length=1)
    documents: tuple[ConversionResult, ...]


class TableAuthoringResult(FrozenModel):
    tables: tuple[StoredTable, ...]
    concepts: tuple[ComposedConcept, ...]
    prose_remainders: tuple[ConversionResult, ...]
    usage: ModelUsage = ModelUsage()


class FormatRoutedComposition(FrozenModel):
    composition: CompositionResult
    tables: tuple[StoredTable, ...] = ()
    tables_kept_as_text: tuple[str, ...] = ()

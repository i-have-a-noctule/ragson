from datetime import date, datetime
from enum import StrEnum
from pathlib import Path
from typing import Literal

from pydantic import Field

from rag_sdk.conversion.schemas import ConversionResult, DocumentBlock, SourceDocument
from rag_sdk.core.schemas import FrozenModel, Score

OKF_VERSION = "0.2"

BundleLayout = Literal["topic_clusters", "heading_tree"]


class BundleComposerName(StrEnum):
    HYBRID_TOPIC = "hybrid_topic"


class ConceptType(StrEnum):
    CONCEPT = "concept"
    GUIDE = "guide"
    REFERENCE = "reference"


class BundleValidatorName(StrEnum):
    OKF_SCHEMA = "okf_schema"
    OKFLINT = "okflint"


class TopicClustererName(StrEnum):
    SCIKIT_LEARN = "scikit_learn"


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


class ComposedBundle(FrozenModel):
    knowledge_base_id: str
    title: str
    okf_version: Literal["0.2"] = OKF_VERSION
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

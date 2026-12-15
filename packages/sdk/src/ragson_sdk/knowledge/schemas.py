from datetime import datetime
from enum import StrEnum
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from ragson_sdk.core.schemas import FrozenModel

DEFAULT_CONCEPT_STATUS = "stable"
PARSE_CACHE_DIRECTORY = ".parsed"
UPLOAD_RESOURCE_SCHEME = "upload://"
METADATA_SUFFIX = ".md"

TrustTier = Literal["unverified", "machine-confirmed", "human-reviewed"]


class KnowledgeBaseLoaderName(StrEnum):
    OKF = "okf"


class SourceRef(BaseModel):
    model_config = ConfigDict(extra="allow", frozen=True)

    resource: str
    id: str | None = None
    title: str | None = None


class ConceptDoc(FrozenModel):
    path: str
    concept_type: str
    title: str
    description: str | None = None
    tags: tuple[str, ...] = ()
    status: str = DEFAULT_CONCEPT_STATUS
    trust_tier: TrustTier = "unverified"
    stale_after: datetime | None = None
    sources: tuple[SourceRef, ...] = ()
    links: tuple[str, ...] = ()
    asset_path: str | None = None
    summary: str | None = None
    body: str
    content_hash: str

    def is_stale(self, now: datetime) -> bool:
        if self.stale_after is None:
            return False
        return now >= self.stale_after


class ConceptLink(FrozenModel):
    source: str
    target: str


class KnowledgeBaseSource(FrozenModel):
    knowledge_base_id: str = Field(min_length=1)
    root: Path
    # The parses of another parser; None reads the parse that the bundle holds.
    parse_root: Path | None = None


class KnowledgeBundle(FrozenModel):
    knowledge_base_id: str
    okf_version: str | None = None
    concepts: tuple[ConceptDoc, ...]
    links: tuple[ConceptLink, ...]

    @property
    def paths(self) -> set[str]:
        return {concept.path for concept in self.concepts}


class LocatedConcept(FrozenModel):
    knowledge_base_id: str
    concept: ConceptDoc


class LocatedAsset(FrozenModel):
    knowledge_base_id: str
    asset_path: str

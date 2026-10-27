from datetime import datetime
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import StringConstraints, field_validator

from rag_sdk.chunking.schemas import ChunkerName
from rag_sdk.core.schemas import FrozenModel
from rag_sdk.ingestion.schemas import IngestionReport

BootstrapOutcome = Literal["ingested", "rebuilt", "failed"]
KnowledgeBaseSyncState = Literal["syncing", "ready", "failed", "skipped"]
MAX_KNOWLEDGE_BASE_NAME_CHARACTERS = 120
MAX_KNOWLEDGE_BASE_DESCRIPTION_CHARACTERS = 2000


class KnowledgeBaseOrigin(StrEnum):
    BUILT_IN = "built_in"
    UPLOADED = "uploaded"
    IMPORTED = "imported"


class KnowledgeBaseInfo(FrozenModel):
    id: str
    name: str | None
    description: str | None
    origin: KnowledgeBaseOrigin
    ingested: bool
    documents: int
    chunks: int
    last_ingested_at: datetime | None
    embedding_model: str | None
    last_ingestion_error: str | None


class KnowledgeBaseStatus(KnowledgeBaseInfo):
    chunker: ChunkerName | None
    last_report: IngestionReport | None


class KnowledgeBaseDetails(FrozenModel):
    name: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=1, max_length=MAX_KNOWLEDGE_BASE_NAME_CHARACTERS
        ),
    ]
    description: (
        Annotated[
            str,
            StringConstraints(
                strip_whitespace=True, max_length=MAX_KNOWLEDGE_BASE_DESCRIPTION_CHARACTERS
            ),
        ]
        | None
    ) = None

    @field_validator("description")
    @classmethod
    def blank_description_is_none(cls, description: str | None) -> str | None:
        return description or None


class BootstrapSummary(FrozenModel):
    ingested: tuple[str, ...] = ()
    rebuilt: tuple[str, ...] = ()
    failed: tuple[str, ...] = ()
    pruned_collections: tuple[str, ...] = ()
    pruned_graph_knowledge_bases: tuple[str, ...] = ()

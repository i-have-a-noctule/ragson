from datetime import datetime
from enum import StrEnum
from typing import Literal

from rag_sdk.chunking.schemas import ChunkerName
from rag_sdk.core.schemas import FrozenModel
from rag_sdk.ingestion.schemas import IngestionReport

BootstrapOutcome = Literal["ingested", "rebuilt", "failed"]


class KnowledgeBaseOrigin(StrEnum):
    BUILT_IN = "built_in"
    UPLOADED = "uploaded"


class KnowledgeBaseInfo(FrozenModel):
    id: str
    origin: KnowledgeBaseOrigin
    ingested: bool
    chunks: int
    last_ingested_at: datetime | None
    embedding_model: str | None
    last_ingestion_error: str | None


class KnowledgeBaseStatus(KnowledgeBaseInfo):
    chunker: ChunkerName | None
    last_report: IngestionReport | None


class BootstrapSummary(FrozenModel):
    ingested: tuple[str, ...] = ()
    rebuilt: tuple[str, ...] = ()
    failed: tuple[str, ...] = ()
    pruned_collections: tuple[str, ...] = ()
    pruned_graph_knowledge_bases: tuple[str, ...] = ()

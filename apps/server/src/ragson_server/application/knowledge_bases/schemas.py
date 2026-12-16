from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import StringConstraints, field_validator

from ragson_sdk.authoring.schemas import BundleComposerName
from ragson_sdk.chunking.schemas import ChunkerName
from ragson_sdk.conversion.schemas import DocumentFormat
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.ingestion.index_options import DocumentParserName
from ragson_sdk.ingestion.pipeline import IngestionPipeline
from ragson_sdk.ingestion.schemas import IngestionReport
from ragson_sdk.lexical.schemas import TextLanguage
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.vector_stores.base import VectorStore

BootstrapOutcome = Literal["ingested", "rebuilt", "failed"]
KnowledgeBaseSyncState = Literal["syncing", "ready", "failed", "skipped"]
MAX_KNOWLEDGE_BASE_NAME_CHARACTERS = 120
MAX_KNOWLEDGE_BASE_DESCRIPTION_CHARACTERS = 2000


class KnowledgeBaseOrigin(StrEnum):
    BUILT_IN = "built_in"
    UPLOADED = "uploaded"
    IMPORTED = "imported"
    BENCHMARK = "benchmark"


class KnowledgeBaseSourceFile(FrozenModel):
    file_name: str
    format: DocumentFormat
    size_bytes: int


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
    # Built-in knowledge bases have no upload manifest, so they have no creation date.
    created_at: datetime | None = None
    # Uploaded knowledge bases only: the files as uploaded and the organiser that placed them.
    source_files: tuple[KnowledgeBaseSourceFile, ...] = ()
    composer: BundleComposerName | None = None
    # None: the text parser of each format.
    parser: DocumentParserName | None = None
    parser_model: str | None = None
    text_language: TextLanguage = TextLanguage.ENGLISH
    preloaded: bool = False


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
    text_language: TextLanguage | None = None

    @field_validator("description")
    @classmethod
    def blank_description_is_none(cls, description: str | None) -> str | None:
        return description or None


class BootstrapSummary(FrozenModel):
    ingested: tuple[str, ...] = ()
    rebuilt: tuple[str, ...] = ()
    failed: tuple[str, ...] = ()
    pruned_collections: tuple[str, ...] = ()
    pruned_lexical_collections: tuple[str, ...] = ()
    pruned_graph_knowledge_bases: tuple[str, ...] = ()


@dataclass(frozen=True, slots=True)
class IngestionClients:
    pipeline: IngestionPipeline
    vector_store: VectorStore
    graph_store: GraphStore | None
    lexical_store: LexicalStore

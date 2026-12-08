from dataclasses import dataclass, field
from typing import Literal

from pydantic import JsonValue

from rag_sdk.chunks.schemas import Chunk
from rag_sdk.core.schemas import JsonObject
from rag_sdk.lexical.schemas import TextLanguage
from rag_sdk.lexical_stores.schemas import LexicalCollectionManifest
from rag_sdk.tracing.schemas import ObservationUsage
from rag_sdk.vector_stores.schemas import CollectionManifest


@dataclass
class StoredCollection:
    chunks: dict[str, Chunk] = field(default_factory=dict[str, Chunk])
    vectors: dict[str, tuple[float, ...]] = field(default_factory=dict[str, tuple[float, ...]])
    manifest: CollectionManifest | None = None


@dataclass
class StoredLexicalCollection:
    language: TextLanguage
    chunks: dict[str, Chunk] = field(default_factory=dict[str, Chunk])
    manifest: LexicalCollectionManifest | None = None


@dataclass(frozen=True)
class StoredNode:
    title: str
    concept_type: str
    content_hash: str


@dataclass
class RecordedObservation:
    kind: Literal["root", "span", "generation"]
    name: str
    input: JsonValue = None
    metadata: JsonObject = field(default_factory=JsonObject)
    model: str | None = None
    tags: tuple[str, ...] = ()
    session_id: str | None = None
    output: JsonValue = None
    usage: ObservationUsage | None = None

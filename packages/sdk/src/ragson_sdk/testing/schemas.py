from dataclasses import dataclass, field
from typing import Literal

from pydantic import JsonValue

from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.lexical.schemas import TextLanguage
from ragson_sdk.lexical_stores.schemas import LexicalCollectionManifest
from ragson_sdk.tracing.schemas import ObservationUsage
from ragson_sdk.vector_stores.schemas import CollectionManifest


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

# Knowledge, Chunks & Chunking Implementation

## Overview

Introduce the typed chunk model (`ConceptAttributes`, `Chunk`, `ChunkSignals`, `RetrievedChunk`), turn `KnowledgeBaseLoader` and `Chunker` into template-method ABCs, and split `chunkers.py` (6 classes + helpers in one file) into one file per chunker. The base `Chunker.chunk` owns chunk construction (ids, ordinals, hashes, concept attributes); implementations only split text.

## Files to Modify/Create

- `rag_sdk/chunks/__init__.py`, `rag_sdk/chunks/schemas.py` (new) — chunk DTOs per `03-design.md` § Data Structures.
- `rag_sdk/chunks/building.py` (new) — `concept_attributes_of`, `text_content_hash`.
- `rag_sdk/knowledge/schemas.py` — add `ConceptLink`, `KnowledgeBaseSource`; `ConceptDoc.type` → `concept_type`; `ConceptDoc.tags/links/sources` → tuples; `KnowledgeBundle.links: tuple[ConceptLink, ...]` (replaces `okf_loader.all_links`); `KnowledgeBundle.concepts` → tuple.
- `rag_sdk/knowledge/base.py` — `KnowledgeBaseLoader` ABC.
- `rag_sdk/knowledge/errors.py` — add `KnowledgeBaseError` root; existing errors subclass it.
- `rag_sdk/knowledge/okf_loader.py` — `OKFBundleLoader` → `OKFKnowledgeBaseLoader`; delete `all_links`.
- `rag_sdk/knowledge/concept_lookup.py` (new) — `ConceptLookup` (used by agentic toolbox, module 08).
- `rag_sdk/chunking/base.py` — `Chunker` ABC.
- `rag_sdk/chunking/schemas.py` — add `ChunkingRequest`, `ChunkingResult`, `TextSection`, `TextSplit`; move `IngestionReport` to `rag_sdk/ingestion/schemas.py`; `chunking_config_adapter` moves here from `chunkers.py`.
- `rag_sdk/chunking/errors.py` — `ChunkingError` root; `UnknownChunkerError(ChunkingError)` is now raised by `build_chunker`'s `assert_never` path (it was dead code).
- `rag_sdk/chunking/text_splitting.py` (new) — `sliding_window_starts`, `split_sentences`, `merge_pieces`, `split_recursively`, `cosine_distance`, `percentile`, constants `SENTENCE_BOUNDARY_PATTERN`, `HEADING_LINE_PATTERN`, `HEADING_PATH_SEPARATOR`, `RECURSIVE_SEPARATORS`, `PERCENT`.
- `rag_sdk/chunking/{whole_document,fixed_size,recursive,sentence,markdown_headings,semantic}.py` (new, one class each).
- `rag_sdk/chunking/factory.py` (new) — `build_chunker`, `default_chunking_config` replaced by `default_chunking_config(*, chunker: ChunkerName, chunk_size: int, chunk_overlap: int)` (no `Settings` import).
- `rag_sdk/chunking/chunkers.py` — delete.
- `rag_sdk/chunking/schemas.py` constants/`ChunkerName` rename: `ChunkerName.WHOLE_DOC` stays value `"whole_doc"`; class `WholeDocChunker` → `WholeDocumentChunker`.
- Callers: `rag_server/application/ingestion/pipeline.py:121,134,199`, `application/ingestion/service.py:70,76,83`, `application/knowledge_bases/service.py:49`, `agentic_tools.py:211`, `composition.py:183-185`, `api/knowledge_bases/router.py:38,155,168`.
- `rag_sdk/core/schemas.py` — delete the metadata-key constants moved temporarily in module 02 once no caller remains (end of module 08).

## Implementation Guidelines

### Knowledge

```python
# rag_sdk/knowledge/schemas.py (additions)
class ConceptLink(FrozenModel):
    source: str
    target: str


class KnowledgeBaseSource(FrozenModel):
    knowledge_base_id: str = Field(min_length=1)
    root: Path


class KnowledgeBundle(FrozenModel):
    knowledge_base_id: str
    root: Path
    okf_version: str | None
    concepts: tuple[ConceptDoc, ...]
    links: tuple[ConceptLink, ...]
```

`ConceptDoc` keeps `model_config = ConfigDict(frozen=True)` but drops `raw_frontmatter: dict[str, object]` if no consumer reads it (grep `raw_frontmatter`; keep it as `JsonObject` otherwise). `KnowledgeBundle` no longer needs `KnowledgeBundle.root` if no caller reads it — grep and drop.

```python
# rag_sdk/knowledge/base.py
class KnowledgeBaseLoader(Component):
    family: ClassVar[str] = "knowledge"
    name: ClassVar[KnowledgeBaseLoaderName]

    @final
    def load(self, source: KnowledgeBaseSource) -> KnowledgeBundle:
        if not source.root.is_dir():
            raise UnknownKnowledgeBaseError(knowledge_base_id=source.knowledge_base_id)
        with self._tracing.span(SpanRequest(name=self.span_name("load"), metadata={"component": self.name, "knowledge_base_id": source.knowledge_base_id})) as observation:
            bundle = self._load(source)
            observation.update(ObservationUpdate(metadata={"concepts": len(bundle.concepts), "links": len(bundle.links)}))
            return bundle

    @abstractmethod
    def _load(self, source: KnowledgeBaseSource) -> KnowledgeBundle: ...
```

`KnowledgeBaseLoaderName(StrEnum)`: `OKF = "okf"`. `UnknownKnowledgeBaseError` gets a keyword-only `__init__(self, *, knowledge_base_id: str)`; update its existing raise sites (`rag_server/application/knowledge_bases/service.py`).

`OKFKnowledgeBaseLoader._load(source)` = old `OKFBundleLoader.load` body with `knowledge_base_id=source.knowledge_base_id` (not `bundle_root.name`) and `links` computed with the old `all_links` comprehension producing `ConceptLink`.

```python
# rag_sdk/knowledge/concept_lookup.py
class ConceptLookup:
    def __init__(self, *, loader: KnowledgeBaseLoader, knowledge_bases_directory: Path) -> None:
        self._loader = loader
        self._knowledge_bases_directory = knowledge_bases_directory
        self._concepts_by_knowledge_base: dict[str, dict[str, ConceptDoc]] = {}

    def find(self, knowledge_base_ids: Sequence[str], concept_path: str) -> LocatedConcept | None:
        for knowledge_base_id in knowledge_base_ids:
            concept = self._concepts(knowledge_base_id).get(concept_path)
            if concept is not None:
                return LocatedConcept(knowledge_base_id=knowledge_base_id, concept=concept)
        return None

    def _concepts(self, knowledge_base_id: str) -> dict[str, ConceptDoc]: ...
```

`LocatedConcept(FrozenModel)`: `knowledge_base_id: str`, `concept: ConceptDoc` (in `knowledge/schemas.py`). `_concepts` returns `{}` for a missing directory (no `UnknownKnowledgeBaseError` — a tool call naming an unknown concept answers "concept not found"), loads through `self._loader.load(KnowledgeBaseSource(...))` wrapped in `measure_latency("document_fetch")`, and caches per instance. The cache keyed by `LAST_INGESTED_AT_METADATA_KEY` in `agentic_tools.py:192-214` is dropped: the toolbox (and so the lookup) lives for one query, so the version key never changed within its lifetime.

### Chunk construction moves into the base

```python
# rag_sdk/chunking/schemas.py (additions)
class TextSection(FrozenModel):
    heading_path: str | None = None
    text: str


class TextSplit(FrozenModel):
    sections: tuple[TextSection, ...]
    usage: ModelUsage = ModelUsage()


class ChunkingRequest(FrozenModel):
    knowledge_base_id: str
    concept: ConceptDoc


class ChunkingResult(FrozenModel):
    chunker: ChunkerName
    chunks: tuple[Chunk, ...]
    usage: ModelUsage = ModelUsage()
```

```python
# rag_sdk/chunking/base.py
CHUNK_ID_SEPARATOR = "::"


class Chunker(Component):
    family: ClassVar[str] = "chunking"
    name: ClassVar[ChunkerName]

    @final
    def chunk(self, request: ChunkingRequest) -> ChunkingResult:
        with self._tracing.span(SpanRequest(name=self.span_name("chunk"), metadata={"component": self.name, "concept_path": request.concept.path})) as observation:
            split = self._split(request.concept)
            chunks = _chunks_from_sections(request, split.sections)
            observation.update(ObservationUpdate(metadata={"chunks": len(chunks)}))
            return ChunkingResult(chunker=self.name, chunks=chunks, usage=split.usage)

    @abstractmethod
    def _split(self, concept: ConceptDoc) -> TextSplit: ...


def _chunks_from_sections(request: ChunkingRequest, sections: Sequence[TextSection]) -> tuple[Chunk, ...]:
    concept_attributes = concept_attributes_of(request.concept)
    non_empty_sections = [section.model_copy(update={"text": section.text.strip()}) for section in sections if section.text.strip()]
    return tuple(
        Chunk(
            chunk_id=f"{request.concept.path}{CHUNK_ID_SEPARATOR}{ordinal}",
            knowledge_base_id=request.knowledge_base_id,
            concept_path=request.concept.path,
            ordinal=ordinal,
            heading_path=section.heading_path,
            text=section.text,
            content_hash=text_content_hash(section.text),
            concept=concept_attributes,
        )
        for ordinal, section in enumerate(non_empty_sections)
    )
```

```python
# rag_sdk/chunks/building.py
def concept_attributes_of(concept: ConceptDoc) -> ConceptAttributes:
    return ConceptAttributes(
        title=concept.title,
        concept_type=concept.concept_type,
        status=concept.status,
        trust_tier=concept.trust_tier,
        tags=concept.tags,
        source_ids=tuple(source.id or source.resource for source in concept.sources),
        stale_after=concept.stale_after,
        is_stale=concept.is_stale(now=datetime.now(UTC)),
    )


def text_content_hash(text: str) -> str:
    return sha256(text.encode("utf-8")).hexdigest()
```

`_chunks_from_sections` is a private module-level function of `chunking/base.py` because it is part of the template. `concept_attributes_of` and `text_content_hash` live in `rag_sdk/chunks/building.py` because the agentic toolbox also builds a whole-document `RetrievedChunk` with concept attributes (module 08). Chunk ids keep the exact `"{path}::{ordinal}"` format: stored ids and the content-hash diffing in the ingestion pipeline depend on it.

### One file per chunker

Each implementation is its old class with `chunk` replaced by `_split` returning `TextSplit`, keyword-only constructor and `tracing` passthrough:

```python
# rag_sdk/chunking/fixed_size.py
class FixedSizeChunker(Chunker):
    name = ChunkerName.FIXED_SIZE

    def __init__(self, *, config: FixedSizeChunking, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._config = config

    @override
    def _split(self, concept: ConceptDoc) -> TextSplit:
        body = concept.body.strip()
        window_starts = sliding_window_starts(len(body), self._config.chunk_size, self._config.chunk_overlap)
        return TextSplit(
            sections=tuple(TextSection(text=body[start : start + self._config.chunk_size]) for start in window_starts)
        )
```

- `WholeDocumentChunker(*, tracing=None)`: one section with the whole body.
- `MarkdownHeadingChunker`: `_split_on_headings`/`_merge_tiny_sections` become module-level private functions returning `list[TextSection]` (no `Section = tuple[str | None, str]` alias).
- `SemanticChunker(*, config, embedding_model: EmbeddingModel, tracing=None)`: embeds sentence windows with `embedding_model.embed(EmbeddingRequest(texts=tuple(windows), input_type="document"))`; returns `TextSplit(..., usage=result.usage)`. The `< 2` sentences guard becomes `MINIMUM_SENTENCES_FOR_TOPIC_SHIFT = 2`.

### Factory

```python
# rag_sdk/chunking/factory.py
def build_chunker(config: ChunkingConfig, *, embedding_model: EmbeddingModel, tracing: TracingRuntime | None = None) -> Chunker:
    match config:
        case WholeDocumentChunking():
            return WholeDocumentChunker(tracing=tracing)
        case FixedSizeChunking():
            return FixedSizeChunker(config=config, tracing=tracing)
        case RecursiveChunking():
            return RecursiveChunker(config=config, tracing=tracing)
        case SentenceChunking():
            return SentenceChunker(config=config, tracing=tracing)
        case MarkdownHeadingsChunking():
            return MarkdownHeadingChunker(config=config, tracing=tracing)
        case SemanticChunking():
            return SemanticChunker(config=config, embedding_model=embedding_model, tracing=tracing)
        case _:
            assert_never(config)
```

`assert_never` from `typing_extensions` makes the match exhaustive under pyright strict; `UnknownChunkerError` is deleted (the discriminated union already rejects unknown chunkers at validation time).

### Caller migration

```python
# rag_server/application/ingestion/service.py (preview_chunking) — before
chunks = chunker.chunk(concept, knowledge_base_id)

# after
chunks = chunker.chunk(ChunkingRequest(knowledge_base_id=knowledge_base_id, concept=concept)).chunks
```

`application/ingestion/service.py:83` `isinstance(request.chunking, SemanticChunking)` → `request.chunking.chunker is ChunkerName.SEMANTIC`.

## Dependencies

- Modules 02 and 03 (`EmbeddingModel` for the semantic chunker).

## Integration Notes

- `Chunk.concept` is the only place concept attributes live from here on; modules 06–08 read `chunk.concept.trust_tier`, `chunk.concept.status`, `chunk.concept.is_stale`, `chunk.concept.title`.
- `RetrievedChunk.title` callers (`weaviate_store.py:64`, `agentic_tools.py:139`, frontend) switch to `concept.title`.

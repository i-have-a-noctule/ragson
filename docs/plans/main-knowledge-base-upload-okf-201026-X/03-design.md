# Technical Design

Paths: `S = packages/rag-sdk/src/rag_sdk`, `R = apps/server/src/rag_server`, `W = apps/web-frontend-ui/src`.

## Architecture Decisions

1. **Two new SDK families, both framework-free:** `conversion` (file → `ConvertedDocument`) and `authoring` (documents → `ComposedBundle` → files on disk → validation). Vendor code (anydoc, markdownify, scikit-learn, okf-schema) lives only in `S/integrations/<vendor>/`.
2. **Strategy pattern = family pattern.** `BundleComposer(Component)` exposes `@final compose(CompositionRequest) -> CompositionResult`; implementations override `_compose`. `BundleComposerName` StrEnum (`HYBRID_TOPIC = "hybrid_topic"`). The server picks the composer through `build_bundle_composer(name, …)` in `R/application/knowledge_base_drafts/factory.py`. The name is persisted in `upload.json`, so regeneration reuses the composer that built the knowledge base.
3. **Intermediate representation.** Every converter returns typed blocks (`DocumentBlock`), never raw strings. The composer works on blocks, so table header/row structure survives (for row-range splitting) and so does heading depth (for segmentation). For PDFs anydoc only offers `to_markdown`; that path, and the HTML/MD/TXT paths, parse Markdown into blocks with one shared helper (`S/conversion/markdown_blocks.py`, using markdown-it-py).
4. **The composer is a pure function.** Same `CompositionRequest` (documents sorted canonically, config, `generated_at`) gives a byte-identical `ComposedBundle`. All ordering is explicit: sort by `(file_name, sha256)`, then block ordinal. Floats are rounded to 6 decimals before clustering. Clusters are ordered by their smallest member key. Slug collisions are suffixed `-2`, `-3`, … in canonical order.
5. **Topic clustering behind a port.** `TopicClusterer` ABC in `S/authoring/clustering.py`, with the scikit-learn implementation in `S/integrations/scikit_learn/topic_clusterer.py`. The composer receives it by injection, so `S/authoring` never imports sklearn.
6. **Validation behind a port.** `BundleValidator` ABC in `S/authoring/validation.py`. It has two implementations:
   - `OKFSchemaBundleValidator` (`S/integrations/okf_schema/`, in-process)
   - `OKFLintBundleValidator` (`S/authoring/validators/okflint_cli.py`, a subprocess that needs no vendor import)

   The server runs every available validator. Any `error` finding blocks publishing.
7. **Draft = staging on disk + in-memory job.** The draft lives at `uploads/<id>/draft/` and holds `originals/`, `converted/`, `bundle/` and `okflint-manifest.yaml`. Its job state is held by `KnowledgeBaseDraftRegistry` on `app.state.knowledge_base_drafts`. Publishing is an atomic directory swap under `app.state.reindex_lock`, so a publish never races bootstrap or a store switch.
8. **Endpoints live in the existing `knowledge_bases` router** as a singular sub-resource `/knowledge-bases/{knowledge_base_id}/draft`. This maps to the frontend feature `knowledge-bases`. The application logic sits in its own domain `R/application/knowledge_base_drafts/`, which mirrors how `application/indexes` serves the same router.
9. **Indexing stays manual after publish**, per the user's choice. Publishing only invalidates the frontend's `["knowledge-bases"]` key.
10. **Delete** is allowed only when `uploads/<id>/upload.json` exists (`origin == "uploaded"`). The steps:
    - every collection with `collection_name_prefix_for(id)` → `VectorStore.delete_collection`
    - `GraphStore.delete_knowledge_base(id)`
    - `IndexBuildRegistry.forget` for each build
    - the `service.py` lock and error dicts
    - dataset assignments, through `DatasetService.assign_knowledge_bases` minus the id
    - the bundle directory and the uploads directory

## Patterns & Conventions

- Family layout: mirror `S/knowledge/{base,schemas,errors}.py` and `S/chunking/` (role folder `chunkers/`). New role folders are `S/conversion/converters/`, `S/authoring/composers/` and `S/authoring/validators/`.
- Base classes mirror `KnowledgeBaseLoader.load` in `S/knowledge/base.py`: a `@final` public method opens the span `<family>.<operation>`, and hooks never trace. Span names: `conversion.convert`, `authoring.compose`, `authoring.validate`.
- Vendor integration shape: mirror `S/integrations/lettucedetect/hallucination_detector.py`, including the top-of-module vendor import, the pyright suppression header for untyped vendors, and translating vendor errors into family errors.
- Lazy vendor import at the server call site: mirror `composition.py::get_tracing`, i.e. a deferred import with `# noqa: PLC0415` inside the `lru_cache` getter.
- Background job: mirror `R/application/indexes/{schemas,registry,service}.py`, i.e. a mutable `IndexBuild`-style model, `track(build, coroutine)`, a `finally` that settles the status, and `asyncio.to_thread` for blocking work.
- HTTP error mapping: mirror `R/api/datasets/dependencies.py::dataset_errors_to_http`, with a context manager `knowledge_base_draft_errors_to_http()` in `R/api/knowledge_bases/dependencies.py`.
- Logging: `logger = get_logger(__name__)` with events `knowledge_base_draft_started`, `knowledge_base_draft_failed`, `knowledge_base_draft_ready`, `knowledge_base_published`, `knowledge_base_deleted` and `document_conversion_skipped`.
- Frontend: mirror `features/knowledge-bases/api/knowledge-base-mutations.ts::useBuildIndex`, `features/experiments/api/experiment-queries.ts` (`pollUntilTerminal`) and `features/datasets/ui/DatasetImportButton.tsx` (hidden file input), and use `ConfirmButton` for delete and discard.

## Dependencies

| Package | Version | Where | Extra |
|---|---|---|---|
| `firecrawl-anydoc` | `==0.2.4` (pinned: Markdown output may change between releases) | rag-sdk | `anydoc` |
| `markdownify` | `>=1.2` (pulls beautifulsoup4) | rag-sdk | `html` |
| `scikit-learn` | `>=1.9.1,<2` (already locked transitively) | rag-sdk | `topic-clustering` |
| `numpy` | `>=2.4` (already locked) | rag-sdk | `topic-clustering` |
| `okf-schema` | `>=0.12.0,<0.13` (0.13.0 unreviewed) | rag-sdk | `okf-validation`; remove from the root `dev` group |
| `markdown-it-py` | `>=4.0` (already locked transitively) | rag-sdk base deps | — |
| `python-multipart` | `>=0.0.20` | rag-server | — |
| `okflint` | unchanged dev dependency (Python ≥3.12), detected at runtime with `shutil.which` | root dev | — |

`all` extra becomes `rag-sdk[chroma,qdrant,pgvector,pinecone,weaviate,neo4j,litellm,local-models,lettucedetect,langfuse,anydoc,html,topic-clustering,okf-validation]`.

## Integration Points

- `R/application/knowledge_bases/registry.py::available_knowledge_bases`: unchanged. Hidden folders (`.<id>.publishing`, `.<id>.previous`) are skipped because they start with `.`.
- `R/application/knowledge_bases/schemas.py::KnowledgeBaseInfo`: add `origin: KnowledgeBaseOrigin`. `R/application/knowledge_bases/service.py::knowledge_base_infos` fills it with `knowledge_base_origin(id, settings)` from the new `R/application/knowledge_base_drafts/storage.py`.
- `R/application/knowledge_bases/service.py`: add `forget_knowledge_base_state(knowledge_base_id)`, which pops `_ingest_locks_by_knowledge_base` and `_last_ingestion_errors_by_knowledge_base`.
- `R/application/indexes/registry.py::IndexBuildRegistry`: add `forget_knowledge_base(knowledge_base_id)`, which drops every key whose first element matches.
- `R/composition.py`:
  - `lifespan`: add `app.state.knowledge_base_drafts = KnowledgeBaseDraftRegistry()` and call `discard_stale_drafts(settings)` (best effort, inside `try/except Exception`, like its neighbours).
  - new getters: `get_document_converter()`, `get_bundle_validators()`, `get_knowledge_base_draft_registry(request)`.
- `R/api/knowledge_bases/router.py`: the new routes (see Data Structures → HTTP).
- `R/config.py::Settings`:
  - `knowledge_base_uploads_directory: Path = Path("./data/knowledge_base_uploads")`
  - `upload_max_file_bytes: int = 25 * 1024 * 1024`
  - `upload_max_files: int = 50`
  - `upload_max_total_bytes: int = 200 * 1024 * 1024`
  - `default_bundle_composer: BundleComposerName = BundleComposerName.HYBRID_TOPIC`
- `.importlinter`:
  - add `rag_sdk.conversion` and `rag_sdk.authoring` to `ports-before-integrations`
  - add them to the `vendor-sdks-confined` source modules
  - add `anydoc`, `markdownify`, `bs4`, `sklearn`, `numpy` and `okf_schema` to its forbidden modules
- `okf-base.yaml`: add the `reference` type to `profile.types`, which keeps `uv run okf-check` and the runtime manifest aligned.
- `W/shared/api/polling.ts::ACTIVE_STATUSES`: add `"converting"`, `"composing"`, `"validating"` and `"publishing"`.
- `W/shared/api/schema.gen.ts`: regenerate with `pnpm generate:api`. The pre-push hook enforces this.

## Data Structures

### `S/conversion/schemas.py`

```python
class DocumentFormat(StrEnum):
    PDF = "pdf"; DOC = "doc"; DOCX = "docx"; ODT = "odt"; RTF = "rtf"; EPUB = "epub"
    PPT = "ppt"; PPTX = "pptx"; ODP = "odp"; XLS = "xls"; XLSX = "xlsx"; ODS = "ods"; CSV = "csv"
    HTML = "html"; MARKDOWN = "markdown"; TEXT = "text"; IMAGE = "image"

class DocumentConverterName(StrEnum):
    ROUTING = "routing"; ANYDOC = "anydoc"; MARKDOWNIFY = "markdownify"
    PASSTHROUGH = "passthrough"; IMAGE_NOTICE = "image_notice"

class SourceDocument(FrozenModel):
    file_name: str                      # sanitized, unique within the knowledge base
    path: Path                          # absolute path of the stored original
    format: DocumentFormat
    sha256: str
    size_bytes: int = Field(ge=0)

BlockKind = Literal["heading", "paragraph", "list", "table", "code", "quote", "rule"]

class TableData(FrozenModel):
    header: tuple[str, ...]
    rows: tuple[tuple[str, ...], ...]

class DocumentBlock(FrozenModel):
    kind: BlockKind
    text: str                           # markdown rendering of the block (tables as GFM)
    level: int | None = None            # heading level 1..6
    ordered: bool = False               # lists
    table: TableData | None = None      # tables

class ConversionStatus(StrEnum):
    CONVERTED = "converted"; SKIPPED = "skipped"; FAILED = "failed"

class ConversionLimitation(StrEnum):
    IMAGE_TEXT_EXTRACTION_UNSUPPORTED = "image_text_extraction_unsupported"
    SCANNED_PDF_NEEDS_OCR = "scanned_pdf_needs_ocr"

class ConversionRequest(FrozenModel):
    document: SourceDocument

class ConversionResult(FrozenModel):
    document: SourceDocument
    status: ConversionStatus
    title: str | None = None            # first H1, else None (composer falls back to file stem)
    blocks: tuple[DocumentBlock, ...] = ()
    markdown: str = ""                  # full converted markdown (stored under draft/converted/)
    limitation: ConversionLimitation | None = None
    error: str | None = None
    converter: DocumentConverterName
```

`ConversionStatus.FAILED` covers the anydoc errors `MalformedError`, `EncryptedError`, `ResourceLimitError` and `MissingPartError`, plus a markdownify parse error. It is returned as state rather than raised, so one bad file never aborts the draft. `UnsupportedDocumentFormatError` is raised only by `detect_document_format` for an unknown extension, and it is checked at upload time.

### `S/authoring/schemas.py`

```python
class BundleComposerName(StrEnum):
    HYBRID_TOPIC = "hybrid_topic"

class ConceptType(StrEnum):
    CONCEPT = "concept"; GUIDE = "guide"; REFERENCE = "reference"

class BundleValidatorName(StrEnum):
    OKF_SCHEMA = "okf_schema"; OKFLINT = "okflint"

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

class SourceCitation(FrozenModel):
    id: str                             # "src-1", "src-2", … in canonical document order
    resource: str                       # "upload://<knowledge_base_id>/<file_name>"
    title: str                          # original file name

class ComposedConcept(FrozenModel):
    path: str                           # bundle-relative, e.g. "leave-vacation/annual-leave.md"
    concept_type: ConceptType
    title: str
    description: str
    tags: tuple[str, ...]
    sources: tuple[SourceCitation, ...]
    body: str                           # markdown body incl. "## Related" section

class ComposedIndexEntry(FrozenModel):
    title: str; link: str; description: str

class ComposedIndex(FrozenModel):
    directory: str                      # "" for bundle root
    title: str
    body_intro: str
    entries: tuple[ComposedIndexEntry, ...]

class ComposedLogEntry(FrozenModel):
    day: date
    lines: tuple[str, ...]

class ComposedBundle(FrozenModel):
    knowledge_base_id: str
    title: str
    okf_version: Literal["0.2"] = "0.2"
    concepts: tuple[ComposedConcept, ...]
    indexes: tuple[ComposedIndex, ...]
    log: tuple[ComposedLogEntry, ...]

class CompositionRequest(FrozenModel):
    knowledge_base_id: str
    title: str
    documents: tuple[ConversionResult, ...]   # only CONVERTED ones are composed; others go to the log
    generated_at: datetime
    previous_log: tuple[ComposedLogEntry, ...] = ()   # kept across regenerations

class CompositionResult(FrozenModel):
    bundle: ComposedBundle
    composer: BundleComposerName
    layout: Literal["topic_clusters", "heading_tree"]  # which path the hybrid composer took
    units: int; folders: int; merged_duplicates: int

class ValidationSeverity(StrEnum):
    ERROR = "error"; WARNING = "warning"

class ValidationFinding(FrozenModel):
    validator: BundleValidatorName
    code: str; severity: ValidationSeverity; message: str
    path: str | None = None             # bundle-relative

class BundleValidationRequest(FrozenModel):
    bundle_root: Path
    manifest_path: Path | None = None   # okflint only

class BundleValidationResult(FrozenModel):
    validator: BundleValidatorName
    findings: tuple[ValidationFinding, ...]
    @property
    def is_conformant(self) -> bool: ...  # no ERROR findings
```

### `S/authoring/clustering.py` (port)

```python
class TopicClustererName(StrEnum):
    SCIKIT_LEARN = "scikit_learn"

class TopicDocument(FrozenModel):
    key: str            # canonical unit key, e.g. "<sha256[:12]>:<ordinal>"
    title: str
    text: str

class TopicClusteringRequest(FrozenModel):
    documents: tuple[TopicDocument, ...]      # canonical order
    distance_threshold: float
    top_terms: int

class TopicClusteringResult(FrozenModel):
    labels: tuple[int, ...]                   # canonical cluster ids, 0..k-1, ordered by smallest member key
    cluster_terms: tuple[tuple[str, ...], ...]   # c-TF-IDF top terms per cluster
    document_terms: tuple[tuple[str, ...], ...]  # top terms per document (tags)
    similarities: tuple[tuple[float, ...], ...]  # rounded cosine matrix (n×n)
    silhouette: float | None                  # None when k < 2 or k == n
```

### Server `R/application/knowledge_base_drafts/schemas.py`

```python
class KnowledgeBaseOrigin(StrEnum):
    BUILT_IN = "built_in"; UPLOADED = "uploaded"

class DraftStatus(StrEnum):
    PENDING = "pending"; CONVERTING = "converting"; COMPOSING = "composing"
    VALIDATING = "validating"; READY = "ready"; PUBLISHING = "publishing"
    PUBLISHED = "published"; FAILED = "failed"

class DraftMode(StrEnum):
    CREATE = "create"; ADD_DOCUMENTS = "add_documents"

class DraftFileOutcome(BaseModel):
    file_name: str; format: DocumentFormat; size_bytes: int
    status: ConversionStatus; limitation: ConversionLimitation | None = None
    limitation_message: str | None = None; error: str | None = None
    is_new: bool                        # False for originals already in the KB (add mode)

class DraftTreeEntry(BaseModel):
    path: str; kind: Literal["concept", "index", "log"]
    title: str; concept_type: ConceptType | None = None; characters: int

class KnowledgeBaseDraft(BaseModel):          # mutable; background task updates in place
    knowledge_base_id: str; title: str; mode: DraftMode
    composer: BundleComposerName; status: DraftStatus = DraftStatus.PENDING
    files: list[DraftFileOutcome] = []
    tree: list[DraftTreeEntry] = []
    findings: list[ValidationFinding] = []
    validators_run: list[BundleValidatorName] = []
    log: list[ComposedLogEntry] = []    # composed log.md entries, persisted into UploadManifest on publish
    layout: Literal["topic_clusters", "heading_tree"] | None = None
    error: str | None = None
    started_at: datetime; finished_at: datetime | None = None

class UploadManifest(FrozenModel):            # uploads/<id>/upload.json
    knowledge_base_id: str; title: str; composer: BundleComposerName
    created_at: datetime; updated_at: datetime
    documents: tuple[SourceDocument, ...]     # paths stored relative to uploads/<id>/originals
    log: tuple[ComposedLogEntry, ...]
```

### HTTP (`R/api/knowledge_bases/router.py`)

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| POST | `/knowledge-bases/{knowledge_base_id}/draft` | multipart: `title: str = Form(...)`, `files: list[UploadFile] = File(...)` | 202 `KnowledgeBaseDraft` | 409 a built-in id, or a draft already active · 413 over the limits · 415 unsupported extension · 422 invalid slug |
| GET | `/knowledge-bases/{knowledge_base_id}/draft` | — | `KnowledgeBaseDraft` | 404 no draft |
| GET | `/knowledge-bases/{knowledge_base_id}/draft/files/{file_path:path}` | — | `DraftFileContent{path, content}` | 404, plus 422 for path traversal |
| POST | `/knowledge-bases/{knowledge_base_id}/draft/publish` | — | `KnowledgeBaseDraft` (status `published`) | 404 · 409 not `ready` |
| DELETE | `/knowledge-bases/{knowledge_base_id}/draft` | — | 204 | 404 · 409 while running |
| DELETE | `/knowledge-bases/{knowledge_base_id}` | — | 204 | 404 · 409 built-in, a draft active, or an index building |

`POST …/draft`:
- **Create mode:** when the id is not on disk and `uploads/<id>/upload.json` does not exist.
- **Add-documents mode:** when `upload.json` exists. `title` is ignored and the manifest title is kept.
- An id on disk without a manifest is built-in → 409 `BuiltInKnowledgeBaseError`.

### Storage layout

```
data/knowledge_bases/<id>/                       published OKF bundle (read by OKFKnowledgeBaseLoader)
data/knowledge_base_uploads/<id>/
  upload.json                                    UploadManifest (marks origin = uploaded)
  originals/<file_name>                          published originals
  converted/<file_stem>.md                       converted markdown of each original (debug/preview)
  draft/                                         only while a draft exists
    originals/<file_name>                        newly uploaded files
    converted/<file_stem>.md
    bundle/                                      staged OKF bundle
    okflint-manifest.yaml
```

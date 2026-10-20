# Server Knowledge Base Drafts Implementation

## Overview

The new application domain `R/application/knowledge_base_drafts/` stores uploads, runs the draft pipeline as a background job, publishes atomically, discards drafts and deletes uploaded knowledge bases. Its routes are added to the existing `/knowledge-bases` router.

## Files to Modify/Create

- `R/application/knowledge_base_drafts/__init__.py` (new)
- `R/application/knowledge_base_drafts/schemas.py` (new): `KnowledgeBaseOrigin`, `DraftStatus`, `DraftMode`, `DraftFileOutcome`, `DraftTreeEntry`, `KnowledgeBaseDraft`, `UploadManifest`, `DraftFileContent`, `UploadLimits`. Shapes follow `03-design.md`.
- `R/application/knowledge_base_drafts/errors.py` (new). The base is `KnowledgeBaseDraftError(Exception)` (same style as `application/indexes/errors.py`). Subclasses, each with kw-only context:
  - `InvalidKnowledgeBaseIdError`
  - `KnowledgeBaseIdConflictError`
  - `BuiltInKnowledgeBaseError`
  - `DraftInProgressError`
  - `UnknownDraftError`
  - `DraftNotReadyError`
  - `UploadLimitExceededError` (fields `limit`, `actual`)
  - `UnsupportedUploadError` (wraps `UnsupportedDocumentFormatError`)
  - `UnknownDraftFileError`
  - `KnowledgeBaseBusyError`
- `R/application/knowledge_base_drafts/storage.py` (new): `KnowledgeBaseUploadPaths` and the pure filesystem functions (see below).
- `R/application/knowledge_base_drafts/registry.py` (new): `KnowledgeBaseDraftRegistry`.
- `R/application/knowledge_base_drafts/factory.py` (new): `build_bundle_composer(name: BundleComposerName, *, tracing) -> BundleComposer`.
- `R/application/knowledge_base_drafts/service.py` (new): `start_draft`, `_run_draft`, `publish_draft`, `discard_draft`, `delete_uploaded_knowledge_base`, `discard_stale_drafts`, `read_draft_file`.
- `R/application/knowledge_bases/schemas.py`: add `origin: KnowledgeBaseOrigin` to `KnowledgeBaseInfo`. Keep `KnowledgeBaseOrigin` in the drafts schemas and import it here; that import stays inside the application layer.
- `R/application/knowledge_bases/service.py`: `knowledge_base_infos` fills `origin=knowledge_base_origin(knowledge_base_id, settings)`, plus the new `forget_knowledge_base_state(knowledge_base_id: str) -> None`.
- `R/application/indexes/registry.py`: new `IndexBuildRegistry.forget_knowledge_base(knowledge_base_id: str) -> None`.
- `R/composition.py`:
  - `get_document_converter()` (lru_cache)
  - `get_bundle_validators()` (lru_cache)
  - `get_knowledge_base_draft_registry(request)`
  - `lifespan` sets `app.state.knowledge_base_drafts` and calls `discard_stale_drafts`
- `R/api/knowledge_bases/router.py`: six new routes.
- `R/api/knowledge_bases/schemas.py`: no request body model is needed (multipart uses `Form` and `File`). Re-export nothing.
- `R/api/knowledge_bases/dependencies.py`: `knowledge_base_draft_errors_to_http()` context manager and `get_upload_limits(settings)`.

## Implementation Guidelines

### Storage (`storage.py`)

```python
KNOWLEDGE_BASE_ID_PATTERN = re.compile(r"^[a-z0-9][a-z0-9_]{0,39}$")
UPLOAD_MANIFEST_FILE = "upload.json"
COPY_CHUNK_BYTES = 1024 * 1024

@dataclass(frozen=True)
class KnowledgeBaseUploadPaths:
    root: Path                     # uploads/<id>
    @property
    def manifest(self) -> Path: return self.root / UPLOAD_MANIFEST_FILE
    @property
    def originals(self) -> Path: return self.root / "originals"
    @property
    def converted(self) -> Path: return self.root / "converted"
    @property
    def draft(self) -> Path: return self.root / "draft"
    @property
    def draft_originals(self) -> Path: return self.draft / "originals"
    @property
    def draft_converted(self) -> Path: return self.draft / "converted"
    @property
    def draft_bundle(self) -> Path: return self.draft / "bundle"
    @property
    def draft_okflint_manifest(self) -> Path: return self.draft / "okflint-manifest.yaml"

def upload_paths(knowledge_base_id: str, settings: Settings) -> KnowledgeBaseUploadPaths
def ensure_valid_knowledge_base_id(knowledge_base_id: str, existing_ids: Sequence[str]) -> None
    # regex → InvalidKnowledgeBaseIdError; any existing id where one is a prefix of the other followed by "_"
    # (collection_name_prefix_for + startswith pruning) → KnowledgeBaseIdConflictError
def knowledge_base_origin(knowledge_base_id: str, settings: Settings) -> KnowledgeBaseOrigin
def read_upload_manifest(paths) -> UploadManifest | None          # model_validate_json
def write_upload_manifest(paths, manifest: UploadManifest) -> None  # write tmp + os.replace
def sanitize_file_name(raw_name: str, taken: Collection[str]) -> str
    # Path(raw_name).name → NFKC → keep [A-Za-z0-9._-], others "_" → strip leading dots → "" raises
    # UnsupportedUploadError → suffix "-2", "-3"… before the extension while name in taken (case-insensitive)
async def store_upload(upload: UploadFile, destination: Path, *, max_file_bytes: int,
                       remaining_total_bytes: int) -> tuple[int, str]   # (size, sha256), chunked copy
```

`store_upload` reads `await upload.read(COPY_CHUNK_BYTES)` in a loop and updates `hashlib.sha256` as it goes. It raises `UploadLimitExceededError` as soon as `size > max_file_bytes` or `size > remaining_total_bytes`, and deletes the partial file before raising.

### Registry (`registry.py`)

Mirror `IndexBuildRegistry`:
- `_drafts: dict[str, KnowledgeBaseDraft]` and `_running_tasks: set[asyncio.Task[None]]`
- `get(knowledge_base_id) -> KnowledgeBaseDraft | None`
- `is_active(knowledge_base_id) -> bool`, which is true when the status is in `ACTIVE_DRAFT_STATUSES = {PENDING, CONVERTING, COMPOSING, VALIDATING, PUBLISHING}`
- `track(draft, work)`, which logs `knowledge_base_draft_task_failed` in its done callback
- `forget(knowledge_base_id)`

### Factory (`factory.py`)

```python
def build_bundle_composer(name: BundleComposerName, *, tracing: TracingRuntime) -> BundleComposer:
    match name:
        case BundleComposerName.HYBRID_TOPIC:
            from rag_sdk.integrations.scikit_learn.topic_clusterer import (  # noqa: PLC0415
                ScikitLearnTopicClusterer,
            )
            return HybridTopicComposer(clusterer=ScikitLearnTopicClusterer(tracing=tracing), tracing=tracing)
```

The deferred import keeps sklearn out of the import graph at server startup. Add a comment that explains this, matching `get_tracing`. Is `rag_server.application` allowed to import `rag_sdk.integrations`? It already does so in `application/providers/factory.py` and `application/infrastructure/factory.py`, so yes. Only `sklearn` itself is forbidden there.

### Composition (`composition.py`)

```python
@lru_cache
def get_document_converter() -> DocumentConverter:
    # Deferred so anydoc / markdownify load only when a document is converted.
    from rag_sdk.integrations.anydoc.document_converter import ANYDOC_FORMATS, AnydocDocumentConverter  # noqa: PLC0415
    from rag_sdk.integrations.markdownify.html_converter import MarkdownifyHtmlConverter  # noqa: PLC0415
    tracing = get_tracing()
    anydoc_converter = AnydocDocumentConverter(tracing=tracing)
    passthrough = PassthroughConverter(tracing=tracing)
    return RoutingDocumentConverter(tracing=tracing, converters_by_format={
        **dict.fromkeys(ANYDOC_FORMATS, anydoc_converter),
        DocumentFormat.HTML: MarkdownifyHtmlConverter(tracing=tracing),
        DocumentFormat.MARKDOWN: passthrough, DocumentFormat.TEXT: passthrough,
        DocumentFormat.IMAGE: ImageNoticeConverter(tracing=tracing),
    })

@lru_cache
def get_bundle_validators() -> tuple[BundleValidator, ...]:
    from rag_sdk.integrations.okf_schema.bundle_validator import OKFSchemaBundleValidator  # noqa: PLC0415
    tracing = get_tracing()
    okflint = shutil.which("okflint")
    return (OKFSchemaBundleValidator(tracing=tracing),
            *((OKFLintBundleValidator(executable=Path(okflint), tracing=tracing),) if okflint else ()))

def get_knowledge_base_draft_registry(request: Request) -> KnowledgeBaseDraftRegistry:
    return request.app.state.knowledge_base_drafts
```

In `lifespan`, after `app.state.database_copy`:
- `app.state.knowledge_base_drafts = KnowledgeBaseDraftRegistry()`
- `try: discard_stale_drafts(settings) except Exception: logger.exception("stale_draft_cleanup_failed")`

### Service (`service.py`)

`start_draft` is async because it streams the uploads:

```python
async def start_draft(*, knowledge_base_id: str, title: str | None, uploads: Sequence[UploadFile],
                      settings: Settings, limits: UploadLimits, registry: KnowledgeBaseDraftRegistry,
                      converter: DocumentConverter, validators: tuple[BundleValidator, ...],
                      tracing: TracingRuntime) -> KnowledgeBaseDraft:
    paths = upload_paths(knowledge_base_id, settings)
    manifest = read_upload_manifest(paths)
    on_disk = available_knowledge_bases(settings.knowledge_bases_directory)
    if knowledge_base_id in on_disk and manifest is None: raise BuiltInKnowledgeBaseError(...)
    if manifest is None: ensure_valid_knowledge_base_id(knowledge_base_id, on_disk)
    if registry.is_active(knowledge_base_id): raise DraftInProgressError(...)
    if len(uploads) > limits.max_files: raise UploadLimitExceededError(...)
    formats = [detect_document_format(u.filename or "") for u in uploads]   # → UnsupportedUploadError
    shutil.rmtree(paths.draft, ignore_errors=True)                           # replaces a failed/ready draft
    ...  # sanitize names against manifest documents + each other, store_upload each, build SourceDocument
    draft = KnowledgeBaseDraft(knowledge_base_id=..., title=manifest.title if manifest else (title or knowledge_base_id),
                               mode=DraftMode.ADD_DOCUMENTS if manifest else DraftMode.CREATE,
                               composer=manifest.composer if manifest else settings.default_bundle_composer,
                               started_at=datetime.now(UTC))
    registry.track(draft, _run_draft(draft, new_documents=..., existing_documents=..., previous_log=..., ...))
    logger.info("knowledge_base_draft_started", knowledge_base_id=..., mode=draft.mode, files=len(uploads))
    return draft
```

`_run_draft` (async). The status goes `CONVERTING → COMPOSING → VALIDATING → READY`, and the blocking work runs in `asyncio.to_thread`:
1. **CONVERTING.**
   - Run `converter.convert(ConversionRequest(document=d))` for each document, existing ones included. Existing documents point at `paths.originals/<name>`, and new ones at `paths.draft_originals/<name>`.
   - Write `result.markdown` to `draft_converted/<stem>.md` (CONVERTED only).
   - Identical sha256 counts as a duplicate, so the second file gets `SKIPPED` with `error="duplicate of <name>"`.
   - Fill `draft.files`. `is_new` is false for existing documents.
   - Log `document_conversion_skipped` for each skip.
2. **COMPOSING.**
   - `composer = build_bundle_composer(draft.composer, tracing=tracing)`.
   - Call `composer.compose(CompositionRequest(knowledge_base_id, title, documents, generated_at=draft.started_at, previous_log=previous_log))`.
   - Call `OKFBundleWriter().write(result.bundle, paths.draft_bundle, generated_at=draft.started_at, composer=draft.composer)`.
   - Write `okflint_manifest_yaml("bundle")` to `paths.draft_okflint_manifest`.
   - Set `draft.layout` and `draft.tree`. The tree comes from the written paths, with `characters` measured from the file sizes.
3. **VALIDATING.**
   - Run `v.validate(BundleValidationRequest(bundle_root=paths.draft_bundle, manifest_path=paths.draft_okflint_manifest))` for each validator.
   - Collect `findings`, sorted, and record `validators_run`.
   - Any ERROR sets `FAILED` with `error="OKF validation failed: N errors"`. Otherwise `READY`.
4. `except (RagSdkError, KnowledgeBaseDraftError) as error`: set `FAILED` and `error=str(error)`, then call `logger.exception("knowledge_base_draft_failed", …)`.
   The `finally` settles any active status to `FAILED` with `UNEXPECTED_DRAFT_FAILURE`, and sets `finished_at`. This mirrors `indexes/service.py::_run_build`.
5. Keep the composed `log` on the draft object as a private attribute (or in a side dict in the registry) so `publish_draft` can persist it. Recommended: add `log: list[ComposedLogEntry] = []` to `KnowledgeBaseDraft`; it is harmless on the wire.

`publish_draft(knowledge_base_id, *, settings, registry, reindex_lock) -> KnowledgeBaseDraft` (async):
- Require `draft.status is READY`; otherwise raise `DraftNotReadyError`. Set `PUBLISHING`.
- `async with reindex_lock`, then `await asyncio.to_thread(_swap_into_place, …)`:
  - `target = knowledge_bases_directory / id`, `staging = knowledge_bases_directory / f".{id}.publishing"`, `previous = … / f".{id}.previous"`
  - `shutil.copytree(paths.draft_bundle, staging)`
  - If `target` exists, `os.replace(target, previous)`
  - `os.replace(staging, target)`, then `shutil.rmtree(previous, ignore_errors=True)`
  - Move `draft_originals/*` → `originals/` and `draft_converted/*` → `converted/`. In add mode, `converted/` is rebuilt fully from the draft, because the draft re-converted every original.
  - Write `UploadManifest` (`created_at` is kept from the previous manifest; `updated_at` is now; `documents` includes every CONVERTED or SKIPPED non-duplicate file; `log` is `draft.log`).
  - `shutil.rmtree(paths.draft)`
- Set `PUBLISHED` and `finished_at`. Log `knowledge_base_published`.
- Indexing is **not** triggered (user decision). If `rebuild` would be needed, the existing ingest/index endpoints handle it later.

`discard_draft(knowledge_base_id, *, settings, registry)`:
- `UnknownDraftError` if there is no draft; `DraftInProgressError` if the draft is active.
- Otherwise `rmtree(paths.draft)` and `registry.forget`. In create mode with no manifest, also `rmtree(paths.root)`.

`read_draft_file(knowledge_base_id, file_path, *, settings) -> DraftFileContent`:
- `candidate = (paths.draft_bundle / file_path).resolve()`
- It must satisfy `candidate.is_relative_to(paths.draft_bundle.resolve())`, `suffix == ".md"` and `is_file()`. Otherwise raise `UnknownDraftFileError`.
- Read it as UTF-8.

`delete_uploaded_knowledge_base(knowledge_base_id, *, settings, vector_store, graph_store, index_builds, drafts, dataset_service, reindex_lock)` (async):
- `BuiltInKnowledgeBaseError` when the origin is not UPLOADED.
- `KnowledgeBaseBusyError` when a draft is active or any `index_builds.builds_for(id)` build is BUILDING. Check the real `builds_for` signature, since it may need the embedding model; if so, iterate `_builds` through a new registry method `is_building_any(knowledge_base_id)`.
- Then, `async with reindex_lock`, inside `to_thread`:
  - For every collection in `vector_store.list_collections()` starting with `collection_name_prefix_for(id) + "_"`, call `delete_collection`.
  - Call `graph_store.delete_knowledge_base(id)`.
  - `rmtree` the bundle directory and `paths.root`.
- Then:
  - `index_builds.forget_knowledge_base(id)`, `drafts.forget(id)` and `forget_knowledge_base_state(id)`.
  - For each dataset in `dataset_service.list_datasets(DatasetSummaryQuery(knowledge_base_id=id))`, call `dataset_service.assign_knowledge_bases(dataset_id, remaining_ids)`. Check the exact `DatasetSummaryQuery` and `assign_knowledge_bases` signatures in `R/application/datasets/`.
  - Log `knowledge_base_deleted`.
- Do the vector and graph deletion **before** removing the folder. If a store call fails, the error propagates and the folder stays, so bootstrap's prune is a second safety net.

`discard_stale_drafts(settings)`: for each `uploads/*/draft`, call `rmtree`. Then, for each `uploads/<id>` that has no `upload.json` (an abandoned create draft), call `rmtree`. Also remove any leftover `knowledge_bases_directory/.*.publishing` and `.*.previous` folders.

### HTTP (`router.py`, `dependencies.py`)

```python
@router.post("/{knowledge_base_id}/draft", status_code=status.HTTP_202_ACCEPTED, response_model=KnowledgeBaseDraft)
async def create_knowledge_base_draft(
    knowledge_base_id: str,
    title: str | None = Form(default=None),
    files: list[UploadFile] = File(...),
    settings: Settings = Depends(get_settings),
    limits: UploadLimits = Depends(get_upload_limits),
    registry: KnowledgeBaseDraftRegistry = Depends(get_knowledge_base_draft_registry),
    converter: DocumentConverter = Depends(get_document_converter),
    validators: tuple[BundleValidator, ...] = Depends(get_bundle_validators),
    tracing: TracingRuntime = Depends(get_tracing),
) -> KnowledgeBaseDraft:
    with knowledge_base_draft_errors_to_http():
        return await start_draft(...)
```

The other routes:
- `GET /{id}/draft`: `registry.get` or 404.
- `GET /{id}/draft/files/{file_path:path}`.
- `POST /{id}/draft/publish` (it reads `request.app.state.reindex_lock` through a small getter in composition, `get_reindex_lock(request)`).
- `DELETE /{id}/draft` → 204.
- `DELETE /{id}` → 204.

`DELETE /{id}` uses `get_dataset_service` from `R/api/datasets/dependencies.py`. Importing it from the knowledge_bases api package is fine: it is the same api layer, and the existing code already shares `api/dependencies.py`.

`knowledge_base_draft_errors_to_http` maps:
- 404: `UnknownDraftError`, `UnknownDraftFileError`, plus `UnknownKnowledgeBaseError` for DELETE when the id is not on disk and has no manifest
- 409: `BuiltInKnowledgeBaseError`, `DraftInProgressError`, `DraftNotReadyError`, `KnowledgeBaseIdConflictError`, `KnowledgeBaseBusyError`
- 413: `UploadLimitExceededError`
- 415: `UnsupportedUploadError`
- 422: `InvalidKnowledgeBaseIdError`
- 503: `VectorStoreOperationError` and `GraphStoreOperationError`, with the log `knowledge_base_delete_store_failed`

Check `Content-Length` up front in the POST handler: `request.headers.get("content-length")` greater than `limits.max_total_bytes + 1 MiB` (multipart overhead) gives 413 before any file is read.

## Dependencies

- Modules 02–05 (converter, composer, writer, validators).
- Existing helpers:
  - `available_knowledge_bases` (`R/application/knowledge_bases/registry.py`)
  - `collection_name_prefix_for` (`S/vector_stores/naming.py`)
  - `get_vector_store` / `get_graph_store` / `get_tracing` / `get_settings` (`R/composition.py`)
  - `DatasetService` (`R/application/datasets/service.py`)

## Integration Notes

- The wire contract consumed by module 07 is `KnowledgeBaseDraft` (statuses as in design), `DraftFileContent{path: str, content: str}`, `KnowledgeBaseInfo.origin`, and the six routes. Run `pnpm generate:api` after this module.
- A published bundle is discovered right away by every existing consumer (directory scan), and it shows `ingested=false` until the user builds an index.
- `UploadLimits{max_file_bytes, max_files, max_total_bytes}` is not exposed through an endpoint (YAGNI). The frontend mirrors the defaults as constants, and a comment there names `Settings` as their source.

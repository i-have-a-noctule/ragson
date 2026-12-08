# Server: drafts, publishing, files and import

| | |
|---|---|
| **What changes** | A draft writes the asset bundle with the originals inside it. Publishing moves that one folder. The API serves each file with its metadata, its parse preview and its original bytes. |
| **Who notices** | The user who creates, reviews, browses or imports a knowledge base. |
| **Files** | 0 new · 12 edited · 0 deleted |
| **Depends on** | [SDK: per-file organisers](../02-sdk-asset-organisers/spec.md) |

## Today → Proposed

**Today.** The draft keeps originals in `draft/originals`, Markdown in `draft/converted` and tables in `draft/tables.sqlite3`, apart from `draft/bundle`. Publishing copies the bundle and moves the rest to `uploads/<id>/`. The file endpoints serve only `.md` text.

**Proposed.** `draft/bundle` holds everything: originals, metadata files, indexes, log and `.parsed/`. Publishing swaps that folder into `knowledge_bases/<id>/`. `uploads/<id>/` keeps only `upload.json` and `draft/`. A file endpoint returns the metadata and the parse preview. A new endpoint returns the original bytes.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/application/knowledge_base_drafts/pipeline.py` | `EDIT` | `+38 −30` | `convert_documents` keeps parses in memory. `compose_bundle` writes the asset bundle. Duplicates become findings. |
| `apps/server/src/rag_server/application/knowledge_base_drafts/publishing.py` | `EDIT` | `+6 −28` | One folder swap. No move of originals, converted Markdown or tables. |
| `apps/server/src/rag_server/application/knowledge_base_drafts/schemas.py` | `EDIT` | `~+20 −25` | `UploadedDocument.asset_path`. `DraftTreeEntry` kind `asset`. `DraftFileContent.preview`. Upload paths lose `originals`, `converted`, tables. |
| `apps/server/src/rag_server/application/knowledge_base_drafts/service.py` | `EDIT` | `~+25 −35` | `start_draft` drops `tabular_strategy`. Existing originals come from the published bundle. `read_draft_file` joins metadata and parse. |
| `apps/server/src/rag_server/application/knowledge_base_drafts/factory.py` | `EDIT` | `~+2 −25` | No table author and no table describer. |
| `apps/server/src/rag_server/application/knowledge_base_drafts/bundle_import.py` | `EDIT` | `~+35 −15` | Keeps every file. Parses each asset that a metadata file names. |
| `apps/server/src/rag_server/application/knowledge_base_drafts/storage.py` | `EDIT` | `~+5 −10` | `original_file_path(bundle_root, asset_path)` with a path-escape check. |
| `apps/server/src/rag_server/application/knowledge_base_drafts/file_routes.py` | `EDIT` | `~+2 −2` | Copy says files stay as uploaded. Table strategies stay for the index builder. |
| `apps/server/src/rag_server/application/knowledge_bases/contents.py` | `EDIT` | `~+25 −10` | Tree of assets. File read returns metadata plus parse preview. |
| `apps/server/src/rag_server/application/knowledge_bases/service.py` | `EDIT` | `~+4 −4` | `documents` counts assets. `tabular_strategy` leaves `KnowledgeBaseInfo`. |
| `apps/server/src/rag_server/api/knowledge_bases/router.py` | `EDIT` | `~+30 −6` | Drops the `tabular_strategy` form field. Adds the two `.../original` endpoints. |
| `apps/server/src/rag_server/api/knowledge_bases/dependencies.py` | `EDIT` | `~+4` | Maps `MissingAssetError` to 404. |

## Steps

### Unit 4 continues — `feat(authoring): organise whole files into an okf asset bundle`

These steps finish the unit opened in [module 2](../02-sdk-asset-organisers/spec.md). Commit once, after step 4.

- [ ] **1. Keep the parse of each conversion.** `convert_documents` returns the parse of each file. Existing documents of an add-documents draft are read from the published bundle at their `asset_path`.
    - *Done when* an add-documents draft converts the old and the new files without reading `uploads/<id>/originals`.
- [ ] **2. Write the asset bundle in `compose_bundle`.** Build `files_for_composition`, compose, then call `write_asset_bundle` into `draft/bundle`.
    - *Done when* `draft/bundle` holds each original with the same sha256 as the upload.
- [ ] **3. Report duplicates as findings.** Turn each `DuplicatePair` into a `ValidationFinding` with code `duplicate_file` and `WARNING` severity.
    - *Done when* the draft of two equal files is `ready` with one warning.
- [ ] **4. Publish one folder.** `publish_draft_files` swaps `draft/bundle` into place and writes the manifest. Remove the moves of originals, converted Markdown and tables.
    - *Done when* `uploads/<id>/` holds only `upload.json` after a publish.

> [!WARNING]
> Do not remove `KnowledgeBaseUploadPaths.originals` until module 5 is done. The migration reads it once. Rename it `legacy_originals`.

### Unit 5 — `feat(knowledge-bases): serve file previews and original downloads`

- [ ] **5. Return the tree of assets.** `knowledge_base_tree` and the draft tree list one `asset` entry per original (path of the original, title, type, `parsed`), plus `index` and `log`.
    - *Done when* the tree of a new knowledge base has no `.md` metadata entry and no `.parsed` entry.
- [ ] **6. Return the metadata and the preview.** `GET .../files/{path}` with the path of an original returns the metadata file as `content` and the parse as `preview`.
    - *Done when* an image returns `preview: null`.
- [ ] **7. Add the original download endpoints.** `GET /knowledge-bases/{id}/files/{path}/original` and `GET /knowledge-bases/{id}/draft/files/{path}/original` return a `FileResponse` with the original bytes.
    - *Done when* the downloaded bytes have the sha256 of the upload.

> [!WARNING]
> Resolve the path and check that it stays inside the bundle root before you open it. Refuse `..`, absolute paths and `.parsed/`. The path comes from the URL.

### Unit 6 — `feat(knowledge-bases): import okf bundles with their assets`

- [ ] **8. Keep every file of an imported bundle.** `store_bundle_uploads` keeps non-`.md` files. Hidden paths and symlinks stay out.
    - *Done when* a zip with `a.pdf` and `a.pdf.md` keeps both files.
- [ ] **9. Parse the referenced assets.** After unpack, convert each asset that a metadata file names in `resource`. Write its parse to `.parsed/`.
    - *Done when* the loader gives that concept a non-empty `body`.

### Unit 7 — `refactor(knowledge-bases): remove the table strategy from knowledge base creation`

- [ ] **10. Remove `tabular_strategy` from the draft.** Remove it from the form, `KnowledgeBaseDraft`, `start_draft` and `KnowledgeBaseInfo`. Keep it readable in an old `upload.json`.
    - *Done when* `make check-api-contract` regenerates the schema without `tabular_strategy` on the draft.

## Changes

> [!NOTE]
> Snippets are orientative. The implementer decides the final code.

### `apps/server/src/rag_server/application/knowledge_base_drafts/pipeline.py`

```diff
--- a/apps/server/src/rag_server/application/knowledge_base_drafts/pipeline.py
+++ b/apps/server/src/rag_server/application/knowledge_base_drafts/pipeline.py
@@ -178,45 +178,53 @@ def write_okflint_manifest(paths: KnowledgeBaseUploadPaths) -> None:
 def compose_bundle(
     draft: KnowledgeBaseDraft,
     paths: KnowledgeBaseUploadPaths,
-    conversions: Sequence[ConversionResult],
+    sources: Sequence[ConvertedSource],
     previous_log: tuple[ComposedLogEntry, ...],
     *,
     composer_name: BundleComposerName,
-    tabular_strategy: TabularStrategy,
     models: ComposerModels,
     settings: Settings,
     tracing: TracingRuntime,
     progress: ProgressListener,
-) -> tuple[FormatRoutedComposition, list[DraftTreeEntry]]:
-    authoring = FormatRoutedAuthoring(
-        composer=build_bundle_composer(
-            composer_name, models=models, settings=settings, tracing=tracing
-        ),
-        table_author=build_table_author(tabular_strategy, models=models, tracing=tracing),
-    )
-    routed = authoring.compose(
+) -> tuple[CompositionResult, list[DraftTreeEntry]]:
+    composer = build_bundle_composer(
+        composer_name, models=models, settings=settings, tracing=tracing
+    )
+    composition = composer.compose(
         CompositionRequest(
             knowledge_base_id=draft.knowledge_base_id,
             title=draft.title,
-            documents=tuple(conversions),
+            files=files_for_composition(source.conversion for source in sources),
             generated_at=draft.started_at,
             previous_log=previous_log,
         ),
         progress=progress,
     )
-    composition = routed.composition
-    paths.draft_tables_database.unlink(missing_ok=True)
-    if routed.tables:
-        write_tables(paths.draft_tables_database, routed.tables)
-    written_paths = write_okf_bundle(
+    asset_path_of_file = {entry.source_file_name: entry.path for entry in composition.bundle.assets}
+    progress(ProgressUpdate(step=DRAFT_STEP_WRITING, done=0, total=1))
+    written_paths = write_asset_bundle(
         composition.bundle,
         paths.draft_bundle,
+        originals={asset_path_of_file[source.file_name]: source.stored_path for source in sources},
+        parses={
+            asset_path_of_file[source.file_name]: source.conversion.markdown
+            for source in sources
+            if source.conversion.status is ConversionStatus.CONVERTED
+        },
         generated_at=draft.started_at,
         composer=composer_name,
     )
     write_okflint_manifest(paths)
     tree = [
         _tree_entry(relative_path, composition.bundle, paths.draft_bundle)
         for relative_path in written_paths
     ]
-    return routed, tree
+    return composition, tree
```

> [!DECISION]
> `ConvertedSource` pairs each `ConversionResult` with the stored path of its original (`draft/originals/<name>` for a new file, the published bundle for an existing one). It lives in `knowledge_base_drafts/schemas.py`.

### `apps/server/src/rag_server/application/knowledge_base_drafts/publishing.py`

```diff
--- a/apps/server/src/rag_server/application/knowledge_base_drafts/publishing.py
+++ b/apps/server/src/rag_server/application/knowledge_base_drafts/publishing.py
@@ -60,7 +60,0 @@
-def _publish_tables_database(paths: KnowledgeBaseUploadPaths) -> None:
-    if paths.draft_tables_database.is_file():
-        paths.draft_tables_database.replace(paths.tables_database)
-        return
-    paths.tables_database.unlink(missing_ok=True)
-
-
@@ -79,17 +72,13 @@ def publish_draft_files(draft: KnowledgeBaseDraft, settings: Settings) -> None:
     paths = upload_paths(draft.knowledge_base_id, settings)
     previous_manifest = read_upload_manifest(paths)
     target = settings.knowledge_bases_directory / draft.knowledge_base_id
     staging = _hidden_sibling(target, PUBLISHING_FOLDER_SUFFIX)
     previous = _hidden_sibling(target, PREVIOUS_FOLDER_SUFFIX)
     remove_directory(staging)
-    shutil.copytree(paths.draft_bundle, staging)
-    kept_new_documents = _move_kept_originals(paths, draft)
-    remove_directory(paths.converted)
-    move_directory_contents(paths.draft_converted, paths.converted)
+    paths.draft_bundle.replace(staging)
+    kept_new_documents = _kept_new_documents(draft)
     # Details edited while the draft was open win over the title the draft started with.
     write_upload_manifest(
         paths,
         UploadManifest(
@@ -98,6 +87,0 @@
-            tabular_strategy=resolved_tabular_strategy(
-                draft.tabular_strategy, previous_manifest, settings.default_tabular_strategy
-            ),
@@ -114,6 +100,5 @@
     remove_directory(previous)
     if target.exists():
         target.replace(previous)
     staging.replace(target)
-    _publish_tables_database(paths)
     remove_directory(previous)
     remove_directory(paths.draft)
```

> [!WARNING]
> Keep the staging folder on the same file system as the target. `Path.replace` fails across devices. If `knowledge_base_uploads` and `knowledge_bases` can be on different disks, fall back to `shutil.move`.

### `apps/server/src/rag_server/api/knowledge_bases/router.py`

```python
@router.get("/{knowledge_base_id}/files/{file_path:path}/original", response_class=FileResponse)
def download_knowledge_base_original(knowledge_base_id: str, file_path: str, ...) -> FileResponse:
    """404 when the path is not an asset of the bundle. Content-Disposition: attachment."""
```

## Contracts

```python
# knowledge_base_drafts/schemas.py
DraftTreeEntryKind = Literal["asset", "concept", "index", "log"]   # "concept" stays for imported .md concepts

class DraftTreeEntry(FrozenModel):
    path: str                    # path of the original for an asset, of the .md file otherwise
    kind: DraftTreeEntryKind
    title: str
    concept_type: str | None = None
    format: DocumentFormat | None = None   # assets only
    size_bytes: int | None = None          # assets only
    parsed: bool = True                    # False for images and scanned PDFs
    characters: int                        # characters of the parse, or of the .md file

class DraftFileContent(FrozenModel):
    path: str
    content: str                 # the metadata file, or the .md file
    preview: str | None = None   # the parse of an asset; None when it has none

class UploadedDocument(FrozenModel):
    file_name: str
    format: DocumentFormat
    sha256: str
    size_bytes: int
    asset_path: str | None = None   # None in a manifest written before CER-88
```

Endpoints:

| Method | Path | Response |
|---|---|---|
| `GET` | `/knowledge-bases/{id}/files` | `list[DraftTreeEntry]` |
| `GET` | `/knowledge-bases/{id}/files/{path}` | `DraftFileContent` |
| `GET` | `/knowledge-bases/{id}/files/{path}/original` | original bytes |
| `GET` | `/knowledge-bases/{id}/draft/files/{path}` | `DraftFileContent` |
| `GET` | `/knowledge-bases/{id}/draft/files/{path}/original` | original bytes |
| `POST` | `/knowledge-bases/{id}/draft` | form: `title`, `composer`, `llm_connection_id`, `llm_model`, `files` |

# SDK: per-file organisers

| | |
|---|---|
| **What changes** | The organisers place whole files into folders and write metadata. They never split, merge, drop or rewrite a file. |
| **Who notices** | The user who reviews a draft: one entry per uploaded file, and a warning for each pair of near duplicates. |
| **Files** | 2 new · 9 edited · 8 deleted |
| **Depends on** | [SDK: OKF asset bundle](../01-sdk-okf-asset-bundle/spec.md) |

## Today → Proposed

**Today.** Each composer segments every document into units, clusters or catalogues the units, merges duplicates and assembles new concept bodies. The table authors replace a spreadsheet with a profile concept.

**Proposed.** Each composer receives one `FileForComposition` per uploaded file (its parse, or no text for an image). It returns an `AssetBundle` with one `AssetEntry` per file, the folders and the duplicate pairs.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/authoring/schemas.py` | `EDIT` | `~+40 −90` | `FileForComposition`, `DuplicatePair`. `CompositionRequest.files`. `CompositionResult.bundle: AssetBundle`. Unit, table and segmentation models go. |
| `packages/rag-sdk/src/rag_sdk/authoring/base.py` | `EDIT` | `~+6 −6` | `compose` checks for at least one file, sorts files by path. Span metadata counts files. |
| `packages/rag-sdk/src/rag_sdk/authoring/asset_paths.py` | `NEW` | `~+50` | `asset_paths(folder_of, file_names)`: slug folders, keep each file name, resolve clashes with `-2`. |
| `packages/rag-sdk/src/rag_sdk/authoring/composers/agentic.py` | `EDIT` | `+70 −150` | One prompt unit per file. Folder plan with intros. File catalogue with summary. Duplicates reported. |
| `packages/rag-sdk/src/rag_sdk/authoring/composers/hybrid_topic.py` | `EDIT` | `~+40 −110` | Cluster whole files. Report pairs at similarity 0.95 or more. No merge. |
| `packages/rag-sdk/src/rag_sdk/authoring/composers/semantic_topic.py` | `EDIT` | `~+2 −2` | Follows the new hybrid hooks. |
| `packages/rag-sdk/src/rag_sdk/authoring/folder_layouts.py` | `EDIT` | `~+10 −60` | `TopicFolderPlanner` names folders of files. `heading_tree_root_folder` goes. |
| `packages/rag-sdk/src/rag_sdk/authoring/descriptions.py` | `EDIT` | `~+5 −5` | `describe_file` from the first sentence of the parse, or from the file name. |
| `packages/rag-sdk/src/rag_sdk/authoring/concept_typing.py` | `EDIT` | `~+8 −15` | `concept_type_of_file(file_name, parse)`. A table format is `reference`. |
| `packages/rag-sdk/src/rag_sdk/authoring/planning.py` | `EDIT` | `~+4 −4` | `ConceptPlanner.catalogue` takes `FileCatalogueRequest`, returns `FileCatalogue`. |
| `packages/rag-sdk/src/rag_sdk/prompts/schemas.py` | `EDIT` | `~+1 −2` | `AUTHORING_FILE_CATALOGUE` replaces `AUTHORING_CONCEPT_PLAN` and `AUTHORING_TABLE_SUBJECT`. |
| `packages/rag-sdk/src/rag_sdk/authoring/file_preparation.py` | `NEW` | `~+40` | `files_for_composition(conversions)`: one file per conversion, `has_text` from the status. |
| `packages/rag-sdk/src/rag_sdk/authoring/segmentation.py` | `DELETE` | `~−305` | No creation step splits a file. |
| `packages/rag-sdk/src/rag_sdk/authoring/bundle_assembly.py` | `DELETE` | `~−174` | Concept bodies are no longer assembled. |
| `packages/rag-sdk/src/rag_sdk/authoring/block_rendering.py` | `DELETE` | `~−26` | Only `bundle_assembly` used it. |
| `packages/rag-sdk/src/rag_sdk/authoring/format_routing.py` | `DELETE` | `~−243` | Tables are no longer routed at creation. |
| `packages/rag-sdk/src/rag_sdk/authoring/table_authors/` | `DELETE` | `~−200` | Moves to the index build (module 4). |
| `packages/rag-sdk/src/rag_sdk/authoring/table_describers/` | `DELETE` | `~−120` | The summary of the metadata file replaces the subject paragraph. |
| `packages/rag-sdk/src/rag_sdk/authoring/okf_writer.py` | `DELETE` | `~−115` | `asset_writer.py` replaces it. Move the shared helpers first. |
| `packages/rag-sdk/src/rag_sdk/authoring/table_extraction.py`, `table_profiles.py` | `EDIT` (move) | `~±0` | Move to `rag_sdk/tables/extraction.py` and `rag_sdk/tables/profile_text.py` for module 4. |

## What the user sees

```text
BEFORE (review step)                    AFTER (review step)
┌──────────────────────────────┐        ┌──────────────────────────────┐
│ 3 files → 41 concepts        │        │ 3 files → 3 entries          │
│ hr/annual-leave.md           │        │ hr/handbook.pdf              │
│ hr/annual-leave-part-2.md    │        │ hr/handbook-2025.pdf         │
│ ... 1 merged duplicate       │        │ ⚠ handbook-2025.pdf looks    │
└──────────────────────────────┘        │   like handbook.pdf          │
 sections, merges, new H1s              └──────────────────────────────┘
                                         whole files, nothing dropped
```

## Steps

### Unit 3 — `refactor(authoring): move table extraction and profiles to the tables family`

- [ ] **1. Move the table helpers.** Move `table_extraction.py` and `table_profiles.py` into `rag_sdk/tables/`. Fix the imports in `query_table.py`, `read_document.py` and `breadcrumbs.py`.
    - *Done when* `make lint` passes and no module imports `rag_sdk.authoring.table_*`.

### Unit 4 — `feat(authoring): organise whole files into an okf asset bundle`

> [!WARNING]
> Do steps 1-4 of [module 3](../03-server-drafts-and-publishing/spec.md) inside this unit, then commit once. The draft pipeline calls `compose`, so a split commit breaks the build.

- [ ] **2. Replace the composition schemas.** `CompositionRequest` carries `files: tuple[FileForComposition, ...]`. `CompositionResult` carries an `AssetBundle` and `duplicates`.
    - *Done when* pyright passes on `rag_sdk/authoring`.
- [ ] **3. Build the asset paths.** `asset_paths` keeps each uploaded file name and puts it under the slug of its folder. Two equal names in one folder get `-2`, `-3` before the extension.
    - *Done when* `asset_paths({"a.pdf": "hr", "A.pdf": "hr"})` gives `hr/a.pdf` and `hr/a-2.pdf` on a case-insensitive check.
- [ ] **4. Rewrite the Agentic composer.** Send one prompt unit per file with an excerpt of its parse, or its file name when it has no text. Ask the folder plan with an intro per folder. Ask the file catalogue per batch of 20 files.
    - *Done when* a fake planner gives one `AssetEntry` per input file, with its summary and related paths.
- [ ] **5. Report duplicates.** Turn each `duplicate_of` proposal into a `DuplicatePair`. Keep both files.
    - *Done when* a fake proposal with `duplicate_of` gives two entries and one pair.
- [ ] **6. Rewrite the topic composers.** Cluster the files on their parse text. A file without text joins the folder of its nearest file name, or the root. Report pairs at similarity 0.95 or more.
    - *Done when* `test_authoring.py` (updated) shows no merged file and one pair for two equal texts.
- [ ] **7. Delete the retired modules.** Delete segmentation, bundle assembly, block rendering, format routing, table authors, table describers and `okf_writer.py`.
    - *Done when* `grep -r "segment_document\|concept_body\|FormatRoutedAuthoring" packages apps` finds nothing.

> [!WARNING]
> Never pass the full parse to the LLM. Cut the excerpt to `batch_excerpt_characters`. A large PDF exceeds the context window.

## Changes

> [!NOTE]
> Snippets are orientative. The implementer decides the final code.

### `packages/rag-sdk/src/rag_sdk/authoring/composers/agentic.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/authoring/composers/agentic.py
+++ b/packages/rag-sdk/src/rag_sdk/authoring/composers/agentic.py
@@ -123,70 +123,36 @@ class AgenticComposer(BundleComposer):
     def _compose(
         self, request: CompositionRequest, progress: ProgressListener
     ) -> CompositionResult:
-        converted = [
-            conversion
-            for conversion in request.documents
-            if conversion.status is ConversionStatus.CONVERTED
-        ]
-        units = qualify_titles(
-            [
-                unit
-                for conversion in converted
-                for unit in segment_document(conversion, self._config.segmentation)
-            ]
-        )
-        if not units:
-            raise NoConvertibleDocumentsError(knowledge_base_id=request.knowledge_base_id)
-        if len(units) > self._config.max_units:
-            raise CompositionTooLargeError(units=len(units), limit=self._config.max_units)
-        unit_ids = [f"{UNIT_ID_PREFIX}{position}" for position in range(1, len(units) + 1)]
+        files = request.files
+        if len(files) > self._config.max_files:
+            raise CompositionTooLargeError(files=len(files), limit=self._config.max_files)
+        file_ids = [f"{FILE_ID_PREFIX}{position}" for position in range(1, len(files) + 1)]
         progress(
             ProgressUpdate(step=COMPOSITION_STEP_PLANNING_FOLDERS, done=0, total=SINGLE_STEP_TOTAL)
         )
-        folders, folder_usage = self._plan_folders(request, units, unit_ids)
-        proposals, concept_usage = self._plan_concepts(units, unit_ids, folders, progress)
-        ...
-        surviving, kept_index = self._resolve_duplicates(units, proposals, index_of_id)
-        titles = self._titles(units, proposals)
-        ...
-        bundle = ComposedBundle(
+        folders, folder_usage = self._plan_folders(request, files, file_ids)
+        proposals, file_usage = self._catalogue_files(files, file_ids, folders, progress)
+        paths = asset_paths(
+            {file.file_name: self._folder_of(proposals.get(file_id), folders)
+             for file_id, file in zip(file_ids, files, strict=True)}
+        )
+        bundle = AssetBundle(
             knowledge_base_id=request.knowledge_base_id,
             title=request.title,
-            concepts=concepts,
-            indexes=bundle_indexes(...),
+            assets=tuple(self._entry(file, proposals.get(file_id), paths) for ...),
+            folders=self._asset_folders(folders, paths),
             log=bundle_log(request, composer=self.name, files=len(files)),
         )
         return CompositionResult(
             bundle=bundle,
             composer=self.name,
-            layout=LAYOUT,
-            units=len(surviving),
             folders=len(bundle.folders),
-            merged_duplicates=len(units) - len(surviving),
-            usage=folder_usage.plus(concept_usage),
+            duplicates=self._duplicates(proposals, file_ids, paths),
+            usage=folder_usage.plus(file_usage),
         )
```

> [!DECISION]
> The organisers never see table rows. A spreadsheet reaches them as one file with a short excerpt of its parse, like any other document.

### `apps/server/src/rag_server/agents/bundle_authoring/prompts.py`

```diff
--- a/apps/server/src/rag_server/agents/bundle_authoring/prompts.py
+++ b/apps/server/src/rag_server/agents/bundle_authoring/prompts.py
@@ class FolderPlanPrompt(Prompt):
-You organise sections of uploaded documents into a knowledge base stored as an Open Knowledge Format (OKF) bundle: a folder tree of Markdown concepts...
+You organise uploaded files into the folders of an Open Knowledge Format (OKF) knowledge base.
+Each file stays unchanged. You only choose folders. Name folders by topic, never by source file.
+For each folder, write one intro sentence that says what the files in it are about.
@@
-class ConceptCataloguePrompt(Prompt):
-    name = PromptName.AUTHORING_CONCEPT_PLAN
+class FileCataloguePrompt(Prompt):
+    name = PromptName.AUTHORING_FILE_CATALOGUE
+# For each file: folder, title, description (one sentence), tags, type,
+# summary (two to four sentences, only facts present in the excerpt),
+# related (ids of other files), duplicate_of (id or null).
```

The agent files in `apps/server/src/rag_server/agents/bundle_authoring/` (`schemas.py`, `agents.py`, `planner.py`) follow the renamed request and output models. Count them in Unit 4.

## Contracts

```python
# rag_sdk/authoring/schemas.py
class FileForComposition(FrozenModel):
    file_name: str                  # uploaded name, unique in the request
    document: SourceDocument        # format, sha256, size_bytes, path of the stored original
    title: str | None               # ConversionResult.title
    text: str                       # the parse; "" when has_text is False
    has_text: bool                  # False for images, scanned PDFs, failed conversions

class DuplicatePair(FrozenModel):
    kept: str                       # asset path
    duplicate: str                  # asset path
    similarity: float | None        # None for an LLM verdict

class CompositionRequest(FrozenModel):
    knowledge_base_id: str
    title: str
    files: tuple[FileForComposition, ...]
    generated_at: datetime
    previous_log: tuple[ComposedLogEntry, ...] = ()

class CompositionResult(FrozenModel):
    bundle: AssetBundle
    composer: BundleComposerName
    folders: int
    duplicates: tuple[DuplicatePair, ...] = ()
    usage: ModelUsage

class AgentFileProposal(FrozenModel):
    id: str
    folder: str
    title: str
    description: str
    tags: tuple[str, ...]
    type: ConceptType
    summary: str
    related: tuple[str, ...]
    duplicate_of: str | None = None

class AgentFolderProposal(FrozenModel):   # adds intro
    id: str
    title: str
    description: str
    intro: str
```

Composition step names kept: `clustering`, `planning_folders`, `cataloguing`. Removed from KB creation: `segmenting`, `assembling`, `profiling_tables`.

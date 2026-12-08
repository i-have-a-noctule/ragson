# SDK: OKF asset bundle

| | |
|---|---|
| **What changes** | The SDK writes and reads a bundle where each original file sits unchanged next to its metadata file and its hidden parse. |
| **Who notices** | Nobody (internal). Every later module builds on this contract. |
| **Files** | 3 new · 6 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** `write_okf_bundle` writes only generated concept `.md` files. `OKFKnowledgeBaseLoader` reads each `.md` file and uses its body as the text to chunk.

**Proposed.** `write_asset_bundle` copies each original, writes its metadata file, its parse in `.parsed/`, one `index.md` per folder and `log.md`. The loader joins a metadata file with its parse: `body` is the parse, `summary` is the metadata body, `asset_path` names the original.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/knowledge/schemas.py` | `EDIT` | `+9 −0` | `ConceptDoc` gets `asset_path` and `summary`. Adds `PARSE_CACHE_DIRECTORY`, `METADATA_SUFFIX`. |
| `packages/rag-sdk/src/rag_sdk/knowledge/okf_loader.py` | `EDIT` | `+40 −4` | `ConceptFrontmatter.resource`. `parse_concept` joins an asset with its parse. |
| `packages/rag-sdk/src/rag_sdk/knowledge/assets.py` | `NEW` | `~+45` | `asset_path_of`, `metadata_path_of`, `parse_path_of`, `read_parse`. Pure path helpers. |
| `packages/rag-sdk/src/rag_sdk/authoring/schemas.py` | `EDIT` | `~+45 −2` | `AssetEntry`, `AssetFolder`, `AssetBundle`, `OKF_VERSION = "0.3"`, `DRAFT_STEP_WRITING`. |
| `packages/rag-sdk/src/rag_sdk/authoring/asset_writer.py` | `NEW` | `~+130` | `write_asset_bundle`, `metadata_file`, `folder_index_file`, `root_index_file`. |
| `packages/rag-sdk/src/rag_sdk/authoring/okf_writer.py` | `EDIT` | `~+4 −6` | Shares `_yaml_scalar`, `_iso_utc`, `log_file` with the asset writer. |
| `packages/rag-sdk/src/rag_sdk/authoring/okflint_manifest.py` | `EDIT` | `~+2 −2` | Declares OKF 0.3. |
| `okf-base.yaml` | `EDIT` | `~+6 −3` | `okf_version: "0.3"`. Allows non-`.md` assets. Excludes `.parsed/`. |
| `packages/rag-sdk/src/rag_sdk/knowledge/errors.py` | `EDIT` | `~+8` | `MissingAssetError` when `resource` names a file that is not in the folder. |

## Steps

### Unit 1 — `feat(knowledge): read okf assets with their parse cache`

- [ ] **1. Add the asset fields to `ConceptDoc`.** Add `asset_path: str | None` and `summary: str | None`, both default `None`.
    - *Done when* every existing `ConceptDoc` constructor still validates.
- [ ] **2. Add the asset path helpers.** Write `knowledge/assets.py` with the functions in Contracts.
    - *Done when* `metadata_path_of("finance/budget.xlsx") == "finance/budget.xlsx.md"` and `parse_path_of` returns `.parsed/finance/budget.xlsx.md`.
- [ ] **3. Join a metadata file with its parse in `parse_concept`.** If the frontmatter has a `resource` that names a sibling non-`.md` file, build an asset concept.
    - *Done when* a bundle with `handbook.pdf`, `handbook.pdf.md` and `.parsed/handbook.pdf.md` loads one concept whose `body` is the parse and whose `asset_path` is `handbook.pdf`.

> [!WARNING]
> Hash the metadata bytes and the parse bytes together. A new parse must change `content_hash`, or the fingerprint skips the rebuild.

- [ ] **4. Keep plain concepts as they are.** A `.md` file without `resource` (an imported concept, a built-in bundle) keeps today's behaviour.
    - *Done when* `test_okf_loader.py` passes with no change.

### Unit 2 — `feat(authoring): write okf 0.3 asset bundles`

- [ ] **5. Add the asset bundle schemas.** Add the models in Contracts to `authoring/schemas.py`.
    - *Done when* pyright strict passes on `rag_sdk`.
- [ ] **6. Write `write_asset_bundle`.** Copy each original with `shutil.copyfile`. Write the metadata file, the parse, each folder `index.md`, the root `index.md` and `log.md`.
    - *Done when* the sha256 of each copied original equals the sha256 of its source file.
- [ ] **7. Move the OKF profile to 0.3.** Update `okf-base.yaml` and the okflint manifest.
    - *Done when* `uv run okf-check` passes on a bundle from step 6.

> [!WARNING]
> Never open an original in text mode. Copy bytes only. A text read changes line endings and encodings.

## Changes

> [!NOTE]
> Snippets are orientative. The implementer decides the final code.

### `packages/rag-sdk/src/rag_sdk/knowledge/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/knowledge/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/knowledge/schemas.py
@@ -8,6 +8,9 @@ from rag_sdk.core.schemas import FrozenModel
 
 DEFAULT_CONCEPT_STATUS = "stable"
+PARSE_CACHE_DIRECTORY = ".parsed"
+METADATA_SUFFIX = ".md"
+
 
 TrustTier = Literal["unverified", "machine-confirmed", "human-reviewed"]
@@ -35,8 +38,14 @@ class ConceptDoc(FrozenModel):
     stale_after: datetime | None = None
     sources: tuple[SourceRef, ...] = ()
     links: tuple[str, ...] = ()
+    # The original file next to this metadata file, relative to the bundle root.
+    asset_path: str | None = None
+    # The generated summary of the metadata file. Never chunked.
+    summary: str | None = None
     body: str
     content_hash: str
```

### `packages/rag-sdk/src/rag_sdk/knowledge/okf_loader.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/knowledge/okf_loader.py
+++ b/packages/rag-sdk/src/rag_sdk/knowledge/okf_loader.py
@@ -119,6 +119,7 @@ class ConceptFrontmatter(BaseModel):
     stale_after: Annotated[datetime | None, BeforeValidator(coerce_stale_after)] = None
     sources: Annotated[tuple[SourceRef, ...], BeforeValidator(_source_entries)] = ()
+    resource: Annotated[str | None, BeforeValidator(_optional_text)] = None
 
 
@@ -161,16 +162,45 @@ def title_from(frontmatter_title: str | None, body: str, concept_path: str) -> str:
-def parse_concept(raw_bytes: bytes, concept_path: str) -> ConceptDoc:
+def parse_concept(
+    raw_bytes: bytes, concept_path: str, *, bundle_root: Path | None = None
+) -> ConceptDoc:
     decoded = raw_bytes.decode("utf-8", errors="replace")
     parsed = frontmatter.loads(decoded)
-    body = parsed.content.strip()
+    metadata_body = parsed.content.strip()
     try:
         concept_frontmatter = ConceptFrontmatter.model_validate(parsed.metadata)
     except ValidationError as error:
         raise InvalidSourceReferenceError(concept_path=concept_path) from error
+    asset_path = asset_path_of(concept_path, concept_frontmatter.resource, bundle_root)
+    parse_bytes = read_parse(bundle_root, asset_path) if asset_path else b""
+    body = parse_bytes.decode("utf-8", errors="replace").strip() if asset_path else metadata_body
     return ConceptDoc(
         path=concept_path,
         ...
-        links=tuple(resolve_concept_links(body, concept_path)),
+        links=tuple(resolve_concept_links(metadata_body, concept_path)),
+        asset_path=asset_path,
+        summary=metadata_body if asset_path else None,
         body=body,
-        content_hash=concept_content_hash(raw_bytes),
+        content_hash=concept_content_hash(raw_bytes + parse_bytes),
     )
@@ -186,7 +216,9 @@ class OKFKnowledgeBaseLoader(KnowledgeBaseLoader):
             concepts.append(
-                parse_concept(file_path.read_bytes(), file_path.relative_to(source.root).as_posix())
+                parse_concept(
+                    file_path.read_bytes(),
+                    file_path.relative_to(source.root).as_posix(),
+                    bundle_root=source.root,
+                )
             )
```

> [!DECISION]
> Links come from the metadata body, not from the parse. The parse of a user document can hold `.md` links that point outside the bundle.

### `packages/rag-sdk/src/rag_sdk/authoring/asset_writer.py` (new)

```python
def metadata_file(entry: AssetEntry, *, generated_at: datetime, composer: BundleComposerName) -> str:
    """Frontmatter: type, title, description, tags, status, resource, sources, generated.
    Body: the summary, then `## Related` with links relative to the folder of the file."""

def folder_index_file(folder: AssetFolder, entries: Sequence[AssetEntry]) -> str:
    """No frontmatter. `# title`, intro, then `* [title](name.ext.md) - description`
    for each file, then `* [Folder](sub/index.md) - intro` for each child folder."""

def root_index_file(bundle: AssetBundle, folders: Sequence[AssetFolder]) -> str:
    """Frontmatter: okf_version "0.3", title, description."""

def write_asset_bundle(
    bundle: AssetBundle,
    root: Path,
    *,
    originals: Mapping[str, Path],   # asset path -> stored original file
    parses: Mapping[str, str],       # asset path -> Markdown parse
    generated_at: datetime,
    composer: BundleComposerName,
) -> tuple[str, ...]:
    """Raise BundleOutputExistsError if root exists. Copy originals with shutil.copyfile.
    Return the sorted relative paths of every written file, parses excluded."""
```

## Contracts

```python
# rag_sdk/knowledge/assets.py
def metadata_path_of(asset_path: str) -> str: ...        # "a/b.pdf" -> "a/b.pdf.md"
def parse_path_of(asset_path: str) -> str: ...           # "a/b.pdf" -> ".parsed/a/b.pdf.md"
def asset_path_of(concept_path: str, resource: str | None, bundle_root: Path | None) -> str | None:
    """resource is relative to the folder of concept_path (OKF 0.3).
    Return None for a URL, a missing resource or a `.md` target.
    Raise MissingAssetError when bundle_root is given and the file is missing."""
def read_parse(bundle_root: Path | None, asset_path: str) -> bytes: ...  # b"" when absent

# rag_sdk/authoring/schemas.py
OKF_VERSION: Final = "0.3"
DRAFT_STEP_WRITING: Final = "writing"

class AssetEntry(FrozenModel):
    path: str                      # "finance/budget-2026.xlsx", unique in the bundle
    source_file_name: str          # the uploaded name, for the log and the draft outcomes
    concept_type: ConceptType
    title: str
    description: str
    tags: tuple[str, ...] = ()
    summary: str | None = None     # None for the local organisers without a summary
    related: tuple[str, ...] = ()  # asset paths of related files
    parsed: bool                   # False for images and scanned PDFs

class AssetFolder(FrozenModel):
    directory: str                 # "" for the root
    title: str
    intro: str

class AssetBundle(FrozenModel):
    knowledge_base_id: str
    title: str
    description: str | None = None
    okf_version: Literal["0.3"] = OKF_VERSION
    assets: tuple[AssetEntry, ...]
    folders: tuple[AssetFolder, ...]
    log: tuple[ComposedLogEntry, ...]
```

Metadata file of one asset:

```markdown
---
type: reference
title: "Budget 2026"
description: "Monthly budget per department for 2026."
tags: ["finance", "budget"]
status: stable
resource: "budget-2026.xlsx"
sources: [{id: src-1, resource: "budget-2026.xlsx", title: "budget-2026.xlsx"}]
generated: {by: process:rag-sdk/agentic, at: 2026-12-08T10:00:00Z}
---

The sheet lists the 2026 budget of each department per month.

## Related

- [Expense policy](../policies/expense-policy.pdf.md)
```

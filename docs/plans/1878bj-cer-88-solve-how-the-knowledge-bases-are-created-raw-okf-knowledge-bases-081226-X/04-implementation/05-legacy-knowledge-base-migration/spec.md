# Boot migration of legacy knowledge bases

| | |
|---|---|
| **What changes** | On boot, each uploaded knowledge base in the old layout is rebuilt once from its originals, then its default index is rebuilt. |
| **Who notices** | The user of an existing install: the first boot takes longer and costs embedding calls. Old testsets of a rebuilt knowledge base lose their expected sources. |
| **Files** | 1 new · 3 edited · 0 deleted |
| **Depends on** | [Server: drafts, publishing, files and import](../03-server-drafts-and-publishing/spec.md), [Index build](../04-tables-and-parse-at-index-build/spec.md) |

## Today → Proposed

**Today.** Bootstrap ingests each folder of `knowledge_bases_directory` as it is. An uploaded knowledge base has split concepts in its bundle and its originals in `uploads/<id>/originals/`.

**Proposed.** Before the ingestion, bootstrap finds each legacy uploaded knowledge base. It rebuilds the bundle from the legacy originals with the stored organiser, publishes it, and removes `originals/`, `converted/` and `tables.sqlite3` from uploads. Built-in and imported knowledge bases stay as they are.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/application/knowledge_base_drafts/legacy_layout.py` | `NEW` | `~+110` | `is_legacy_uploaded`, `rebuild_legacy_knowledge_base`, `migrate_legacy_knowledge_bases`. |
| `apps/server/src/rag_server/application/knowledge_bases/bootstrap.py` | `EDIT` | `~+12 −1` | Calls the migration before the ingestion loop. A rebuilt knowledge base gets `rebuild=True`. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `~+3` | Passes the converter and the composer factory to bootstrap. |
| `apps/server/src/rag_server/application/knowledge_base_drafts/schemas.py` | `EDIT` | `~+3 −3` | Removes `legacy_originals`, `converted` and `tables_database` from the upload paths after the migration uses them. |

## Steps

### Unit 10 — `feat(knowledge-bases): rebuild legacy uploaded knowledge bases on boot`

- [ ] **1. Detect the legacy layout.** A knowledge base is legacy when its manifest has `source == "documents"`, a document without `asset_path`, and `uploads/<id>/originals/` exists.
    - *Done when* a built-in, an imported and a new knowledge base all return `False`.
- [ ] **2. Rebuild one knowledge base.** Convert the legacy originals, compose with the stored composer, write the asset bundle in a staging folder, then swap it in with the publish code.
    - *Done when* the rebuilt bundle holds each original with its manifest sha256.

> [!WARNING]
> Fall back to `hybrid_topic` when the stored composer is `agentic` and no language model is reachable. Log `legacy_knowledge_base_rebuilt_without_agent`. A boot must not stop on a provider outage.

- [ ] **3. Update the manifest, then remove the legacy files.** Write `asset_path` into each manifest document. Only then remove `originals/`, `converted/` and `tables.sqlite3`.
    - *Done when* a second boot finds no legacy knowledge base and changes nothing.
- [ ] **4. Rebuild the default index.** Bootstrap ingests a migrated knowledge base with `rebuild=True`.
    - *Done when* `GET /knowledge-bases/{id}/status` shows the new concept count after boot.
- [ ] **5. Isolate failures.** One failed migration logs `legacy_knowledge_base_migration_failed` and leaves that knowledge base in the old layout. The others continue.
    - *Done when* a knowledge base with a corrupt original does not block the boot.

> [!WARNING]
> Write the manifest before you delete the legacy files. If the process stops between the two, the next boot sees `asset_path` set and only cleans up.

## Changes

> [!NOTE]
> Snippets are orientative. The implementer decides the final code.

### `apps/server/src/rag_server/application/knowledge_base_drafts/legacy_layout.py` (new)

```python
def is_legacy_uploaded(paths: KnowledgeBaseUploadPaths, manifest: UploadManifest | None) -> bool: ...

def rebuild_legacy_knowledge_base(
    knowledge_base_id: str,
    *,
    settings: Settings,
    converter: DocumentConverter,
    composer_of: Callable[[BundleComposerName], BundleComposer],
) -> None:
    """Convert legacy originals -> compose -> write_asset_bundle into .<id>.publishing
    -> swap into knowledge_bases/<id> -> manifest with asset_path -> remove legacy files."""

def migrate_legacy_knowledge_bases(...) -> tuple[str, ...]:
    """Return the ids that were rebuilt. Catch DRAFT_PROCESSING_ERRORS per knowledge base."""
```

### `apps/server/src/rag_server/application/knowledge_bases/bootstrap.py`

```diff
--- a/apps/server/src/rag_server/application/knowledge_bases/bootstrap.py
+++ b/apps/server/src/rag_server/application/knowledge_bases/bootstrap.py
@@ def bootstrap_knowledge_bases(...)
+    rebuilt_layouts = set(migrate_legacy_knowledge_bases(settings=settings, converter=converter, composer_of=composer_of))
     for knowledge_base_id in available_knowledge_bases(settings.knowledge_bases_directory):
-        await run_ingestion(pipeline, knowledge_base_id, chunking=None, rebuild=False)
+        await run_ingestion(
+            pipeline, knowledge_base_id, chunking=None, rebuild=knowledge_base_id in rebuilt_layouts
+        )
```

> [!DECISION]
> The migration reuses the draft code (`convert_documents`, `compose_bundle`, the publish swap) instead of a second writer. One code path writes every bundle.

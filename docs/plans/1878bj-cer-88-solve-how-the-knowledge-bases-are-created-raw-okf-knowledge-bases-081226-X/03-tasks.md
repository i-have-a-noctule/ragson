# Implementation Tasks

## Task Breakdown

### [SDK: OKF asset bundle](04-implementation/01-sdk-okf-asset-bundle/spec.md)
- [x] 1. Add the asset fields to `ConceptDoc`.
- [x] 2. Add the asset path helpers.
- [x] 3. Join a metadata file with its parse in `parse_concept`.
- [x] 4. Keep plain concepts as they are.
- [x] **Commit.** `feat(knowledge): read okf assets with their parse cache` ← after steps 1-4
- [x] 5. Add the asset bundle schemas.
- [x] 6. Write `write_asset_bundle`.
- [x] 7. Move the OKF profile to 0.3.
- [x] **Commit.** `feat(authoring): write okf 0.3 asset bundles` ← after steps 5-7

### [SDK: per-file organisers](04-implementation/02-sdk-asset-organisers/spec.md)
- [x] 1. Move the table helpers.
- [x] **Commit.** `refactor(authoring): move table extraction and profiles to the tables family` ← after step 1
- [x] 2. Replace the composition schemas.
- [x] 3. Build the asset paths.
- [x] 4. Rewrite the Agentic composer.
- [x] 5. Report duplicates.
- [x] 6. Rewrite the topic composers.
- [x] 7. Delete the retired modules.
- [x] *(continue in the server module: steps 1-4 belong to the same commit)*

### [Server: drafts, publishing, files and import](04-implementation/03-server-drafts-and-publishing/spec.md)
- [x] 1. Keep the parse of each conversion.
- [x] 2. Write the asset bundle in `compose_bundle`.
- [x] 3. Report duplicates as findings.
- [x] 4. Publish one folder.
- [x] **Commit.** `feat(authoring): organise whole files into an okf asset bundle` ← after organisers steps 2-7 and server steps 1-4
- [x] 5. Return the tree of assets.
- [x] 6. Return the metadata and the preview.
- [x] 7. Add the original download endpoints.
- [x] **Commit.** `feat(knowledge-bases): serve file previews and original downloads` ← after steps 5-7
- [x] 8. Keep every file of an imported bundle.
- [x] 9. Parse the referenced assets.
- [x] **Commit.** `feat(knowledge-bases): import okf bundles with their assets` ← after steps 8-9
- [x] 10. Remove `tabular_strategy` from the draft.
- [x] **Commit.** `refactor(knowledge-bases): remove the table strategy from knowledge base creation` ← after step 10

### [Index build: tables, parses and agent tools](04-implementation/04-tables-and-parse-at-index-build/spec.md)
- [x] 1. Move `TabularStrategy` and add it to the chunking config.
- [x] 2. Route spreadsheets by strategy.
- [x] 3. Add the two table chunkers.
- [x] 4. Name the breadcrumb from the asset.
- [x] **Commit.** `feat(chunking): handle spreadsheet assets per index with a table strategy` ← after steps 1-4
- [x] 5. Add the `-rows` index id suffix.
- [x] 6. Write the tables in the build.
- [x] 7. Remove the tables with the index.
- [x] 8. Point the agent tools at the new data.
- [x] **Commit.** `feat(indexes): write index-scoped tables and serve parses to the agent tools` ← after steps 5-8

### [Boot migration of legacy knowledge bases](04-implementation/05-legacy-knowledge-base-migration/spec.md)
- [x] 1. Detect the legacy layout.
- [x] 2. Rebuild one knowledge base.
- [x] 3. Update the manifest, then remove the legacy files.
- [x] 4. Rebuild the default index.
- [x] 5. Isolate failures.
- [x] **Commit.** `feat(knowledge-bases): rebuild legacy uploaded knowledge bases on boot` ← after steps 1-5

### [Web UI: creation, Files tab and index builder](04-implementation/06-web-ui/spec.md)
- [x] 1. Regenerate the API types.
- [x] 2. Remove the table strategy from creation.
- [x] 3. Build the asset view model.
- [x] 4. Show an asset in `BundleBrowser`.
- [x] **Commit.** `feat(web): show knowledge base files as originals with a preview` ← after steps 1-4
- [x] 5. Add the Tables choice.
- [x] 6. Update the progress labels.
- [x] **Commit.** `feat(web): choose the table strategy when building an index` ← after steps 5-6

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
- [x] **Commit the gate's changes.** `fix: {subject}` for bug fixes, `refactor: {subject}` for polish.

## Task Order

```mermaid
flowchart LR
  M1[1 SDK asset bundle] --> M2[2 Organisers]
  M2 --> M3[3 Server drafts]
  M1 --> M4[4 Index build]
  M2 --> M4
  M3 --> M5[5 Migration]
  M4 --> M5
  M3 --> M6[6 Web UI]
  M4 --> M6
```

Organisers Unit 4 and the first four server steps form one commit. The draft pipeline calls `compose`, so a split breaks the build.

## Deviations from the plan

- **OKF 0.3 and okflint (user decision).** The installed okflint 0.5 refuses an `okf_version: "0.3"` manifest and a root `index.md` with `title`/`description`. The root `index.md` frontmatter holds only `okf_version: "0.3"`, the okflint manifest stays at 0.2, and `okf-base.yaml` is unchanged.
- **Hidden folders and originals in validation (user decision).** okf-schema and okflint both read `.parsed/`. `BundleValidator` drops findings under a hidden folder and on originals that a metadata file claims (an uploaded Markdown original has no frontmatter).
- **Markdown originals.** A `.md` `resource` is an asset too; the loader drops each claimed original from the concepts. `asset_path_of` returns `None` for a missing original instead of raising; `MissingAssetError` serves the download endpoints (404).
- **No `ConvertedSource`.** `SourceDocument.path` already names the stored original (`draft/originals/` or the published bundle).
- **Failed conversions** are kept as originals without a parse, like images.
- **Duplicate findings** come from a new `BundleValidatorName.ORGANISER`.
- **Tables per knowledge base, not per index.** The tables depend only on the parses, so `index_tables_directory/<id>.sqlite3` holds them, written by every ingestion (`run_ingestion` → `KnowledgeBaseTables.prepare`, inside the ingestion lock). `query_table` is offered only when the queried index uses `table_profiles`. Table ids come from the asset path (`asset_table_identifier`) so the profile chunks and the SQL tables always agree.
- **Table chunker names** live in `TableChunkerName`, so the wire enum `ChunkerName` keeps only the chunkers an index can choose.
- **Fingerprint.** The default `tabular_strategy` stays out of the chunking fingerprint, so existing indexes keep their digest.
- **Upload paths** keep `legacy_originals`, `converted` and `tables_database`: a failed migration retries on the next boot.
- **Verification.** The browser pane cannot open the `Documents` folder (macOS: operation not permitted), so render tests of `BundleBrowser` replace the check in the browser.

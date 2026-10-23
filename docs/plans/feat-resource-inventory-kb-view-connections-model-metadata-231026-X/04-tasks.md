# Implementation Tasks

## Task Breakdown

### 01 · Knowledge base contents API
- [x] Add `UnknownKnowledgeBaseFileError` and map it (with `UnknownKnowledgeBaseError`) to 404
- [x] Create `application/knowledge_bases/contents.py` with `knowledge_base_tree` and `read_knowledge_base_file`
- [x] Add `GET /knowledge-bases/{id}/files` and `GET /knowledge-bases/{id}/files/{path}`
- [x] Regenerate `openapi.json` and `schema.gen.ts`

### 02 · Knowledge Bases screen
- [x] Remove the Datasets slot from the route and `KnowledgeBasesPage`
- [x] Extract `BundleBrowser` from `DraftPreview`; `DraftPreview` uses it
- [x] Add queries for files, file and status, plus the `KnowledgeBaseStatus` / `IngestionReport` aliases
- [x] Add `describeIngestionReport` and its test
- [x] Add `KnowledgeBaseContentsDrawer` and the "View" action in `KnowledgeBaseLane`
- [x] Rewrite rule 4's slot example in `project-architecture.md`

### 03 · Datasets screen
- [x] Render `KnowledgeBaseDatasets` in `DatasetsPage` as "By knowledge base", using display names
- [x] Drop its "Open Datasets" link and its public export
- [x] Prefetch knowledge bases in the datasets route loader

### 04 · Wizard readiness
- [x] Add `model/step-readiness.ts` and its test (source, organise, chunking, embedding, details)
- [x] Add the `ReadinessHint` component
- [x] Wire disabled state and hints into Source, Organise, Chunking and Build index
- [x] Wire them into `IndexBuildForm` and `KnowledgeBaseDetailsForm`
- [x] Remove the submit-time checks that readiness now covers

### 05 · Connections inventory
- [x] Extend `ResourceInventory` (header, tones, disabled items) and `inventory.css`, including a distinct look for "locked"
- [x] Add `availableProviderTypes`, `inventorySelectionOf` and the connected sort, with tests
- [x] Rework the `ProvidersPage` groups and move the Add button to the header
- [x] Add `initialProviderType` to `ConnectionForm`
- [x] Add `availableInfrastructureTypes` and its test
- [x] Rework `InfrastructurePage` groups and the Add button
- [x] Add `initialType` to `InfrastructureConnectionForm`
- [x] Add the `test_connections_on_startup` setting and the boot test task in `lifespan`
- [x] Turn the setting off in `conftest`

### 06 · Model metadata (server)
- [x] Add schemas: `ModelBenchmark`, `LocalModelHardware`, `LocalModelSpec` fields, `ProviderTypeSpec.openrouter_creator`
- [x] Fill hardware values for the 14 local catalog entries
- [x] Set `openrouter_creator` on the direct providers
- [x] Write the refresh script, the Makefile target and the generated `model_benchmark_snapshot.json`
- [x] Add the `model_benchmark_catalog.py` loader
- [x] Add `fetch_openrouter_model_catalog` and `OpenRouterCatalogCache`, plus the composition wiring and settings
- [x] Add `benchmark_matching.py` and its test
- [x] Enrich catalog, live and local options in `model_listing.py`, including the rerank per-query price
- [x] Add `estimate_local_model_hardware` and fill `LocalModelInfo.hardware` / `.benchmark`
- [x] Regenerate `openapi.json` and `schema.gen.ts`

### 07 · Model selector UI
- [x] Add aliases for `ModelBenchmark` / `LocalModelHardware`
- [x] Add `model-option-facts.ts` and its test; update the `describeModelOption` tests
- [x] Show the facts and the sources footnote, with AA attribution, in `ModelCombobox`
- [x] Show the benchmark and hardware facts in `LocalModelConfirmDialog`
- [x] Add CSS for `.model-combobox-facts` and `.model-combobox-sources`

### Verification
- [x] Run `make check`, `pnpm --filter web-frontend-ui test` and `make check-api-contract`
- [x] Preview `/knowledge-bases`, `/knowledge-bases/new`, `/datasets`, `/providers` and `/infrastructure`, and open a model combobox

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the change once it is applied:
  - [x] **Bug sweep:** launch a subagent to search the modified code for bugs, issues and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish:** launch a subagent that invokes the `codebase-change` skill and applies the polish directly to the changed files. It deletes unnecessary comments, makes the code self-explanatory, gives every variable an obvious purpose, improves readability and maintainability, and removes unnecessary complexity. It also fixes any real issues the bug sweep found.

## Task Order

```
01 KB contents API ──► 02 KB screen ──► 03 Datasets screen
04 Wizard readiness            (independent)
05 Connections inventory       (independent)
06 Model metadata server ──► 07 Model selector UI
                     all ──► Verification ──► Quality gate
```

01→02 and 06→07 share the regenerated `schema.gen.ts`. Regenerate once per backend module, before its UI module.

## Deviations taken during implementation

- **Boot connection probes live in the application layer.** `probe_read_only_provider_connections` / `probe_read_only_infrastructure_connections` sit next to the existing runners in each `connection_testing.py`; `composition.py` only schedules them. Orchestration in the wiring file would break the layering rule.
- **`OpenRouterCatalogCache.catalog()` returns an `OpenRouterCatalog` DTO** (models plus `retrieved_on`) instead of a bare mapping, so the Artificial Analysis benchmark carries the real fetch date.
- **The OpenRouter fetch raises `ModelCatalogUnavailableError`** (infrastructure) instead of leaking `httpx.HTTPError` into the application layer.
- **Benchmark lookup is case-insensitive**: OpenRouter lowercases ids (`qwen/qwen3-embedding-0.6b`) that MTEB spells in mixed case.
- **The snapshot holds every MTEB row with a Retrieval score** (255 entries, ~84 KB), not only the curated models, so inspected custom Hugging Face models get a score too.
- **JevBench rows name no OpenRouter id**, so decision scores come only from `JEVBENCH_ALIASES`.
- **`describeModelOption` keeps the "can't call tools" warning** whenever it applies, appended to the price or memory fact.
- **The memory-estimate assumption is a visible hint** in the download dialog rather than a tooltip, so it reaches touch screens.
- **`BundleBrowser` takes the file query result** (`UseQueryResult<DraftFileContent>`) rather than a hand-built status object; both draft and published file queries return that shape. Its file pane gained a "Try again" button.
- **`pnpm check:ci` does not exist** in `apps/web-frontend-ui/package.json`; `pnpm check` (Biome) is the final gate.

# Technical Design

## Architecture Decisions

1. **Published KB contents come from disk, not the vector store.** `GET /knowledge-bases/{id}/files` reuses `imported_bundle_tree` (`application/knowledge_base_drafts/bundle_import.py:157`) on `settings.knowledge_bases_directory / id`. The draft registry is forgotten on publish, so the draft endpoints cannot serve this.
2. **Readiness is pure model logic.** `features/knowledge-bases/model/step-readiness.ts` returns `Readiness = { ready: true } | { ready: false; reason: string }`. The UI only disables the button and renders the reason. The existing `{ ok, message }` readers stay because they still build requests.
3. **`ResourceInventory` is extended, not forked.** It gains a `header` slot, `group.tone="available"`, `item.tagTone="active"`, and `item.disabled` / `item.title`.
4. **Static benchmark data lives in a generated JSON inside `rag_server/infrastructure/catalogs/`.** AGENTS.md places static catalogs there. The data is JSON, not Python literals, because a script regenerates it.
5. **LLM benchmark and OpenRouter prices are runtime-only.** `OpenRouterCatalogCache` sits in `application/providers/` and is created on `app.state` in `lifespan`. It is never persisted, as Artificial Analysis terms require.
6. **Enrichment happens once, in `model_listing.py`.** Catalog, live and local options all pass through `_with_metadata`. The frontend formats the data and never derives it.
7. **Boot connection tests run as a non-blocking `asyncio` task.** They reuse `run_and_store_connection_test` and `run_and_store_infrastructure_connection_test` through `asyncio.to_thread`, sequentially, and are cancelled on shutdown.

## Patterns & Conventions

| Need | Mirror |
|---|---|
| Drawer anatomy | `features/knowledge-bases/ui/ChunkingPreviewDrawer.tsx:29-82` |
| Disabled + reason | `ChunkingPreviewDrawer.tsx:31-50` (`aria-describedby`), `experiments/ui/ExperimentForm.tsx:166-176` (live hint) |
| Read-only reason on writes | `ProvidersPage.tsx:29,126` (`READ_ONLY_REASON`, `title`) |
| Query options + keys | `features/datasets/api/dataset-queries.ts:5-13` |
| Pure model tests | flat `test("…")`, e.g. `knowledge-bases/model/chunking-preview.test.ts` |
| Path-guarded file read | `application/knowledge_base_drafts/service.py:219-233` |
| Error → HTTP mapping | `api/knowledge_bases/dependencies.py:70` (`DRAFT_NOT_FOUND_ERRORS`) |
| Background test after create | `api/providers/router.py:95-100` |
| Boot steps that never block | `composition.py:557-574` (`try/except … logger.exception`) |
| OpenRouter HTTP fetch | `infrastructure/connections/openrouter_models.py:21-29` |
| Option meta in Command | `ModelCombobox.tsx:142-178`, `.menu-item-meta` |
| Spec catalogs | `infrastructure/catalogs/local_model_catalog.py` (tuple + `MappingProxyType`) |

Naming: spell names out (`knowledge_base_id`, `estimated_memory_megabytes`). Log structured events (`logger.info("startup_connection_tests_finished", tested=n)`). No `cast`, and no `except Exception` outside the documented boot boundary.

## Dependencies

- No new Python or JS packages.
- `httpx` (present) for the OpenRouter catalog and the refresh script.
- litellm 1.105.1 bundled `model_cost`, unchanged.
- External data:
  - MTEB results API, CC0.
  - JevBench JSON v1.6.1, MIT.
  - Ettin blog and Agentset leaderboard values, hand-curated with source and date.
  - OpenRouter `/api/v1/models`, live.

## Integration Points

- `api/knowledge_bases/router.py`: new `GET /{knowledge_base_id}/files` and `GET /{knowledge_base_id}/files/{file_path:path}`.
- `api/providers/router.py:156` `list_connection_models`: new `OpenRouterCatalogCache` dependency.
- `application/providers/model_listing.py`:
  - `list_connection_models` (`:239`), `list_models` (`:223`), `_catalog_option` (`:84`), `_local_options` (`:201`);
  - live options built at `:154-188`.
- `infrastructure/local_models/local_model_manager.py`: `list_models` and `inspect` (`:178-206`) fill `hardware`.
- `composition.py`:
  - `lifespan` (`:545`): adds `openrouter_catalog` and the `startup_connection_tests` task;
  - new `get_openrouter_catalog_cache`.
- `config.py`: `test_connections_on_startup`, `fetch_live_model_benchmarks`, `model_catalog_refresh_hours`.
- Frontend:
  - `routes/knowledge-bases/index.tsx`;
  - `KnowledgeBasesPage`, `KnowledgeBaseLane` (`:127` actions), `DraftPreview` → `BundleBrowser`;
  - `DatasetsPage`;
  - `ProvidersPage` (`:49-75` groups, `:121-134` Add), `ConnectionForm`;
  - `InfrastructurePage` (`:68-82`, `:128-141`), `InfrastructureConnectionForm`;
  - `ResourceInventory`;
  - `ModelCombobox` (`:142-178`), `LocalModelConfirmDialog` (`:25-52`), `model-catalog.ts#describeModelOption` (`:309`).

## Data Structures

```python
# infrastructure/catalogs/schemas.py
BenchmarkName = Literal["mteb_retrieval", "ettin_rerank", "agentset_elo", "jevbench", "artificial_analysis_intelligence"]

class ModelBenchmark(FrozenModel):
    name: BenchmarkName
    label: str
    value: float
    benchmark_version: str | None = None
    source_label: str
    source_url: str
    retrieved_on: date

class LocalModelHardware(FrozenModel):
    parameter_count: int
    estimated_memory_megabytes: int
    accelerator: Literal["cpu_ok", "gpu_recommended"]
    is_estimated: bool = True

class LocalModelSpec(FrozenModel):            # += 
    parameter_count: int
    estimated_memory_megabytes: int

class ProviderTypeSpec(ConnectionTypeSpec):   # +=
    openrouter_creator: str | None = None

# infrastructure/local_models/schemas.py
class LocalModelInfo(FrozenModel):            # +=
    hardware: LocalModelHardware | None = None
    benchmark: ModelBenchmark | None = None

# application/providers/schemas.py
class ProviderModelOption(FrozenModel):       # +=
    benchmark: ModelBenchmark | None = None
    cost_per_thousand_queries: float | None = None
    hardware: LocalModelHardware | None = None

# infrastructure/connections/openrouter_models.py
class OpenRouterModelInfo(FrozenModel):
    model_id: str
    input_cost_per_million_tokens: float | None
    output_cost_per_million_tokens: float | None
    intelligence_index: float | None

# application/knowledge_bases/errors.py
class UnknownKnowledgeBaseFileError(Exception):  # knowledge_base_id, file_path → 404
```

Snapshot file:

```json
{
  "generated_on": "2026-10-23",
  "models": {
    "Qwen/Qwen3-Embedding-0.6B": {"name": "mteb_retrieval", "label": "MTEB(Multilingual, v2) Retrieval · nDCG@10", "value": 64.65, "source_label": "MTEB", "source_url": "https://huggingface.co/spaces/mteb/leaderboard", "retrieved_on": "2026-10-23"}
  }
}
```

Frontend:

```ts
// features/knowledge-bases/model/step-readiness.ts
export type Readiness = { ready: true } | { ready: false; reason: string };

// features/providers/model/model-option-facts.ts
export function modelOptionFacts(option: ProviderModelOption): { benchmark: string; cost: string };
export function benchmarkSourcesOf(options: readonly ProviderModelOption[]): string[];

// shared/ui/ResourceInventory.tsx
interface InventoryItem { id: string; label: string; marker: ReactNode; tag?: string; tagTone?: "active"; disabled?: boolean; title?: string }
interface InventoryGroup { id: string; label: string; items: InventoryItem[]; emptyNote?: string; tone?: "available" }
interface ResourceInventoryProps { label: string; groups: InventoryGroup[]; selectedId: string | null; onSelect(id: string): void; header?: ReactNode; footer?: ReactNode }
```

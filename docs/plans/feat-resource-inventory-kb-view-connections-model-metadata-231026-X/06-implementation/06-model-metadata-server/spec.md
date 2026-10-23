# Model Metadata (Server) Implementation

## Overview

Every `ProviderModelOption` (and `LocalModelInfo`) gains: a **benchmark** from the discipline's reference leaderboard, **prices** where known, and for local models **estimated hardware**. Sources:

| Capability | Benchmark | How it is obtained |
|---|---|---|
| embedding | MTEB Retrieval mean, nDCG@10 (×100): `MTEB(Multilingual, v2)` → fallback `MTEB(eng, v2)` | Bundled snapshot (CC0) |
| rerank | Local cross-encoders: Ettin study, MTEB(eng, v2) Retrieval nDCG@10 after reranking. API rerankers: Agentset ELO | Bundled snapshot (hand-curated in the refresh script) |
| decision | JevBench composite (Benchmark Heaven, MIT) with the JevBench version | Bundled snapshot |
| llm | Artificial Analysis Intelligence Index | **Live** from `GET https://openrouter.ai/api/v1/models?output_modalities=all` (no auth), in-memory cache. **Never** stored on disk (AA Data Platform Terms §2.3–2.5) |

| Price | Source |
|---|---|
| llm, embedding (per 1M tokens) | litellm `model_cost` (existing), else the OpenRouter catalog for OpenRouter connections |
| rerank | litellm `input_cost_per_query` → per 1,000 queries; else per-token as today. Ignore OpenRouter rerank prices (API returns "0") |
| decision | OpenRouter catalog `pricing.prompt` |
| local | none (free); hardware instead |

## Files to Modify/Create

- `apps/server/src/rag_server/infrastructure/catalogs/schemas.py` — add `ModelBenchmark`, `LocalModelHardware`; extend `LocalModelSpec` with `parameter_count: int`, `estimated_memory_megabytes: int`; extend `ProviderTypeSpec` with `openrouter_creator: str | None = None`.
- `apps/server/src/rag_server/infrastructure/catalogs/model_benchmark_snapshot.json` (new, generated) — `{ "generated_on": "YYYY-MM-DD", "models": { "<model id>": ModelBenchmark } }`.
- `apps/server/src/rag_server/infrastructure/catalogs/model_benchmark_catalog.py` (new) — loads the JSON once (`importlib.resources`), exposes `MODEL_BENCHMARK_CATALOG: Mapping[str, ModelBenchmark]` and `model_benchmark(model_id: str) -> ModelBenchmark | None`.
- `apps/server/src/rag_server/infrastructure/catalogs/local_model_catalog.py` — fill `parameter_count` / `estimated_memory_megabytes` for the 14 entries (values below).
- `apps/server/src/rag_server/infrastructure/catalogs/provider_catalog.py` — set `openrouter_creator` for OpenAI (`openai`), Anthropic (`anthropic`), Gemini / Vertex (`google`), Mistral (`mistralai`), Cohere (`cohere`), xAI (`x-ai`), DeepSeek (`deepseek`), and any other direct provider whose ids match OpenRouter's `<creator>/<model>`; leave Bedrock / Azure / compatible endpoints `None`.
- `apps/server/src/rag_server/infrastructure/connections/openrouter_models.py` — add `fetch_openrouter_model_catalog(*, timeout_seconds) -> tuple[OpenRouterModelInfo, ...]` (no auth header) parsing `id`, `pricing.prompt`, `pricing.completion`, `benchmarks.artificial_analysis.intelligence_index`.
- `apps/server/src/rag_server/infrastructure/local_models/hardware.py` (new) — `estimate_local_model_hardware(parameter_count: int | None) -> LocalModelHardware | None` for non-curated models.
- `apps/server/src/rag_server/infrastructure/local_models/local_model_manager.py` — curated: hardware from the spec; inspected/custom: `parameter_count` from `HfApi.model_info(...).safetensors.total` (already reachable where `inspect` sums file sizes, `:178-206`) → `estimate_local_model_hardware`.
- `apps/server/src/rag_server/infrastructure/local_models/schemas.py` — `LocalModelInfo` += `hardware: LocalModelHardware | None = None`, `benchmark: ModelBenchmark | None = None`.
- `apps/server/src/rag_server/application/providers/openrouter_catalog.py` (new) — `OpenRouterCatalogCache` (TTL cache, see below).
- `apps/server/src/rag_server/application/providers/benchmark_matching.py` (new) + `apps/server/tests/test_benchmark_matching.py` — `openrouter_model_ids(spec: ProviderTypeSpec, model: str) -> tuple[str, ...]` (candidate ids).
- `apps/server/src/rag_server/application/providers/schemas.py` — `ProviderModelOption` += `benchmark: ModelBenchmark | None = None`, `cost_per_thousand_queries: float | None = None`, `hardware: LocalModelHardware | None = None`.
- `apps/server/src/rag_server/application/providers/model_listing.py` — enrich every option (catalog, live, local) in one `_with_metadata(...)` pass; read `input_cost_per_query`.
- `apps/server/src/rag_server/composition.py` — `app.state.openrouter_catalog = OpenRouterCatalogCache(...)` in `lifespan`; `get_openrouter_catalog_cache()` dependency; pass it into `list_connection_models`.
- `apps/server/src/rag_server/api/providers/router.py` (`:156`) — inject the cache into the models endpoint.
- `apps/server/src/rag_server/config.py` — `model_catalog_refresh_hours: int = 24`, `fetch_live_model_benchmarks: bool = True` (tests set it `False`).
- `apps/server/scripts/refresh_model_benchmarks.py` (new) + root `Makefile` target `refresh-model-benchmarks` — regenerates the snapshot JSON.
- `apps/server/tests/conftest.py` — `fetch_live_model_benchmarks=False`.
- Regenerate `apps/web-frontend-ui/openapi.json` + `src/shared/api/schema.gen.ts`.

## Implementation Guidelines

### Data structures (orientative)

```python
# infrastructure/catalogs/schemas.py
BenchmarkName = Literal["mteb_retrieval", "ettin_rerank", "agentset_elo", "jevbench", "artificial_analysis_intelligence"]

class ModelBenchmark(FrozenModel):
    name: BenchmarkName
    label: str                 # "MTEB(Multilingual, v2) Retrieval · nDCG@10"
    value: float               # as published: 64.65, 1544, 71.5, 57.6
    benchmark_version: str | None = None   # "v1.6.1", "v4.3.2"
    source_label: str          # "MTEB", "Artificial Analysis via OpenRouter", "JevBench (Benchmark Heaven)"
    source_url: str
    retrieved_on: date

class LocalModelHardware(FrozenModel):
    parameter_count: int
    estimated_memory_megabytes: int      # peak inference RAM/VRAM, fp32, batch 32 × 512 tokens, + runtime
    accelerator: Literal["cpu_ok", "gpu_recommended"]
    is_estimated: bool = True            # no creator in the catalog publishes RAM/VRAM guidance (checked 2026-10-23)
```

- Name the value `value`, not `score`: AGENTS.md reserves "score" for `[0, 1]` higher-is-better quantities; benchmark values are shown as published and never compared across `name`s.
- `accelerator = "gpu_recommended"` when `parameter_count >= 300_000_000`, else `"cpu_ok"`.

### Local hardware values (from the research, fp32 peak + ~512 MB runtime, rounded)

| model_id | parameter_count | estimated_memory_megabytes |
|---|---|---|
| BAAI/bge-m3 | 568_000_000 | 3800 |
| Qwen/Qwen3-Embedding-0.6B | 596_000_000 | 3900 |
| sentence-transformers/all-MiniLM-L6-v2 | 22_700_000 | 1200 |
| sentence-transformers/all-mpnet-base-v2 | 109_000_000 | 1700 |
| BAAI/bge-small-en-v1.5 | 33_400_000 | 1200 |
| BAAI/bge-base-en-v1.5 | 109_000_000 | 1700 |
| intfloat/multilingual-e5-large | 560_000_000 | 3800 |
| intfloat/e5-base-v2 | 109_000_000 | 1700 |
| nomic-ai/nomic-embed-text-v1.5 | 137_000_000 | 1850 |
| Alibaba-NLP/gte-multilingual-base | 305_000_000 | 2500 |
| mixedbread-ai/mxbai-embed-large-v1 | 335_000_000 | 2900 |
| BAAI/bge-reranker-v2-m3 | 568_000_000 | 3800 |
| cross-encoder/ms-marco-MiniLM-L-6-v2 | 22_700_000 | 1200 |
| mixedbread-ai/mxbai-rerank-base-v1 | 184_000_000 | 2000 |

Use the exact `model_id` strings already in `local_model_catalog.py`.

`estimate_local_model_hardware` for custom models: `round(parameter_count * 4 / 1e6 * 1.45 + 512)` MB — calibrated to the table above (weights fp32 × ~1.45 for activations at batch 32 × 512, + runtime). `None` when the parameter count is unknown.

### Snapshot generator (`apps/server/scripts/refresh_model_benchmarks.py`)

- Embeddings: `GET https://mteb-leaderboard-backend.hf.space/v1/benchmarks/{name}/scores` for `MTEB(Multilingual, v2)` then `MTEB(eng, v2)`; per model take `scoresByTaskType.Retrieval` from the first benchmark where it is non-null. Keys: HF id for local models; for API models a curated `EMBEDDING_ALIASES` dict in the script mapping the id the app lists (litellm bare id) → MTEB name, e.g. `"text-embedding-3-small": "openai/text-embedding-3-small"`, `"embed-v4.0": "Cohere/Cohere-embed-v4.0"`, `"voyage-3.5": "mongodb/voyage-3.5"`, `"gemini-embedding-001": "google/gemini-embedding-001"`, `"jina-embeddings-v3": "jinaai/jina-embeddings-v3"`. Write one key per id the UI can show (bare and provider-prefixed), so lookup is a dict get.
- Rerankers: constants in the script (no API exists): Ettin values `BAAI/bge-reranker-v2-m3 55.26`, `cross-encoder/ms-marco-MiniLM-L-6-v2 50.82`, `mixedbread-ai/mxbai-rerank-base-v1 48.65` (source https://huggingface.co/blog/ettin-reranker); Agentset ELO `rerank-v3.5 1451`, `rerank-v4.0-pro 1629`, `rerank-v4.0-fast 1510`, `rerank-2.5 1544`, `rerank-2.5-lite 1520`, `jina-reranker-v2-base-multilingual 1327` (source https://agentset.ai/rerankers, retrieved_on 2026-02-15).
- Decision: `GET https://benchmarkheaven.com/api/decision-results/jevbench/v1.6.1/json`; key by the OpenRouter id where the row names one, plus a `JEVBENCH_ALIASES` dict (`"Jev 1.13.0" → "typesafe/jev-1.13"`). Do **not** alias 1.14 to 1.13 (unmeasured).
- Never writes LLM / Artificial Analysis data.
- Uses `httpx` (already a dependency); deterministic key order (`sort_keys=True`); `generated_on` = today.

### OpenRouter catalog cache

```python
class OpenRouterCatalogCache:
    def __init__(self, *, refresh_after: timedelta, retry_after: timedelta, timeout_seconds: float, enabled: bool) -> None: ...
    def models(self) -> Mapping[str, OpenRouterModelInfo]:
        # returns {} when disabled; fetches lazily on first call and after refresh_after;
        # on httpx.HTTPError: logger.warning("openrouter_catalog_unavailable", error=...), keep the last good copy, try again after retry_after (5 min)
```

- Guard the refresh with a `threading.Lock` (the models endpoint is sync and runs in the threadpool).
- `httpx.HTTPError` is the vendor-boundary exception (no `except Exception`).

### Matching

```python
def openrouter_model_ids(spec: ProviderTypeSpec, model: str) -> tuple[str, ...]:
    if spec.provider_type is ProviderType.OPENROUTER:
        return (model,)
    if spec.openrouter_creator is None:
        return ()
    bare = model.split("/", 1)[-1]
    dotted = re.sub(r"(?<=\d)-(?=\d)", ".", bare)   # claude-opus-5-5 → claude-opus-5.5
    return tuple(dict.fromkeys((f"{spec.openrouter_creator}/{bare}", f"{spec.openrouter_creator}/{dotted}")))
```

Tests: OpenRouter passthrough, OpenAI bare id, Anthropic dash→dot, provider without creator → `()`.

### Enrichment in `model_listing.py`

```python
def _with_metadata(option, spec, openrouter_models) -> ProviderModelOption:
    benchmark = model_benchmark(option.model) or _llm_benchmark(option, spec, openrouter_models)
    prices = _openrouter_prices(option, spec, openrouter_models)  # only when litellm gave none
    return option.model_copy(update={...})
```

- `_catalog_option` adds `cost_per_thousand_queries=_per_thousand(model_details.get("input_cost_per_query"))`.
- Live options currently carry only ids; look them up in `model_cost` the same way `tool_calling_support` does (`_routing_prefixes`) to fill prices/context, then `_with_metadata`.
- Local options: `benchmark=model_benchmark(model_id)`, `hardware=` from `LocalModelManager` info.
- `_llm_benchmark` builds a `ModelBenchmark(name="artificial_analysis_intelligence", label="Artificial Analysis Intelligence Index", source_label="Artificial Analysis via OpenRouter", source_url="https://artificialanalysis.ai", retrieved_on=<cache fetch date>)` only for `capability is LLM`.

## Dependencies

`httpx` (present). No new packages. Network at runtime only for the OpenRouter catalog (optional, degrades to no LLM benchmark).

## Integration Notes

- Wire additions consumed by module 07: `ProviderModelOption.benchmark`, `.cost_per_thousand_queries`, `.hardware`; `LocalModelInfo.hardware`, `.benchmark`. All optional → existing clients unaffected.
- Layering: schemas + snapshot + hardware estimate in `infrastructure`; cache + matching + enrichment in `application`; `ProviderModelOption` stays in application. `importlib.resources` needs the JSON inside the `rag_server` package (hatchling includes it by default).
- `lint-imports`: no vendor SDK is introduced (`httpx` is already used in `infrastructure/connections`).

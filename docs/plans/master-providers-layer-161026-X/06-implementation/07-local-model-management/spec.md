# Local Model Management Implementation

## Overview

Local embedding and rerank models are downloaded explicitly, only after the user confirms in the UI. Before confirming, the UI shows each model's info. This module covers inspect, download (as a background task with progress), status and delete. Adapters never download implicitly.

## Files to Modify/Create

- `infrastructure/providers/local_model_manager.py` (new): `LocalModelManager`, `LocalModelInfo`, `LocalModelState`.
- `application/providers/local_model_downloads.py` (new): `LocalModelDownloadRegistry`, which mirrors `application/indexes/registry.py`, and `LocalModelDownload`.
- `composition.py`:
  - `lifespan` sets `app.state.local_model_downloads = LocalModelDownloadRegistry()`;
  - add the accessor `get_local_model_downloads(request: Request)`, following `composition.py:210-219`;
  - add `get_local_model_manager()` with `@lru_cache`.

## Implementation Guidelines

### Data shapes
```python
class LocalModelState(StrEnum):
    NOT_DOWNLOADED = "not_downloaded"
    DOWNLOADING = "downloading"
    READY = "ready"
    FAILED = "failed"


class LocalModelInfo(BaseModel):  # frozen; response
    model_id: str
    capability: ProviderCapability
    display_name: str
    curated: bool  # in LOCAL_MODEL_CATALOG
    dimensions: int | None
    max_sequence_tokens: int | None
    size_bytes: int | None  # live from HF when inspected, else approximate * 1_000_000
    size_is_approximate: bool
    languages: str | None
    license: str | None
    description: str | None
    requires_remote_code: bool
    remote_code_accepted: bool
    state: LocalModelState
    downloaded_bytes: int | None  # during download
    error: str | None
    huggingface_url: str  # f"https://huggingface.co/{model_id}"
```

### LocalModelManager (orientative)
```python
class LocalModelManager:
    def __init__(self, *, marker_directory: Path) -> None: ...   # marker_directory = settings.provider_connections_database_path.parent / "local_models"

    def list_models(self, capability: ProviderCapability | None = None) -> list[LocalModelInfo]
        # curated catalog entries ∪ custom models that have a marker file; state from is_downloaded()
    def is_downloaded(self, model_id: str) -> bool
        # huggingface_hub.try_to_load_from_cache(model_id, "config.json") is a str path AND marker file exists
        # (marker guarantees we downloaded it via this flow; pre-existing bge-m3 / Qwen3 caches → see Migration below)
    def inspect(self, model_id: str, capability: ProviderCapability) -> LocalModelInfo
        # HfApi().model_info(model_id, files_metadata=True): size = sum(sibling.size for weights+config files in allow_patterns);
        # license from card_data.license; reject when model_info.library_name not in {"sentence-transformers", "transformers"} → InvalidProviderConfigurationError
        # repo id validated with regex r"^[A-Za-z0-9][A-Za-z0-9._-]*/[A-Za-z0-9][A-Za-z0-9._-]*$"
    def download(self, model_id: str, capability: ProviderCapability, *, accept_remote_code: bool,
                 progress: Callable[[int], None]) -> None
        # requires_remote_code and not accept_remote_code → InvalidProviderConfigurationError
        # snapshot_download(model_id, allow_patterns=ALLOW_PATTERNS) ; then write marker JSON
    def delete(self, model_id: str) -> None
        # scan_cache_dir() → repo matching model_id → delete_revisions(*all revision hashes).execute(); remove marker
    def remote_code_accepted(self, model_id: str) -> bool     # read from marker
```
- `ALLOW_PATTERNS = ["*.json", "*.safetensors", "*.txt", "*.model", "tokenizer*", "modules.json", "1_Pooling/*", "2_Normalize/*", "*.py"]`. Include `*.py` only when the download accepted remote code. Exclude `*.bin`, `*.onnx`, `*.h5` and `*.msgpack`, so the download is not multiplied.
- The marker file is `marker_directory / f"{model_id.replace('/', '__')}.json"`, containing `{"model_id", "capability", "remote_code_accepted", "downloaded_at"}`.
- Progress: while `snapshot_download` runs in a worker thread, poll every 1 second. Sum the file sizes under `HF_HUB_CACHE/models--{org}--{name}/blobs/`, including `*.incomplete` files, and call `progress(bytes)`.
- **Migration:** `BAAI/bge-m3` and `Qwen/Qwen3-Embedding-0.6B` may already be in the HF cache from today's implicit downloads. On startup, `adopt_existing_cache()` writes a marker for every curated model that `try_to_load_from_cache(model_id, "config.json")` already finds, so users are not asked to download it again. This applies to curated models without `requires_remote_code` only.

### LocalModelDownloadRegistry
- Keyed by `model_id`, it stores `LocalModelDownload(model_id, state, downloaded_bytes, total_bytes, error, started_at, finished_at)`.
- `start(model_id, capability, accept_remote_code, manager)`:
  - If a download for that model is already running, return the existing one (idempotent).
  - Otherwise create the task with `asyncio.get_running_loop().create_task(asyncio.to_thread(manager.download, ..., progress=callback))`.
  - The callback updates `downloaded_bytes`. The update is thread-safe: assigning an int is atomic, and the UI only reads.
- On success, state becomes `READY`. On failure, state becomes `FAILED` with `error=str(error)` and the failure is logged with `logger.exception("local_model_download_failed", model_id=...)`.
- `list_models` in the API merges the registry state over the manager's state, so `DOWNLOADING` comes from the registry.

## Dependencies

- `huggingface_hub`, a transitive dependency through sentence-transformers: `snapshot_download`, `HfApi`, `try_to_load_from_cache`, `scan_cache_dir`, `constants.HF_HUB_CACHE`.
- Module 03 (`LOCAL_MODEL_CATALOG`).

## Integration Notes

- The resolver (module 06) calls `is_downloaded` to validate local selections. The factory reads `remote_code_accepted` to pass `trust_remote_code` to `LocalEmbeddings`.
- The API endpoints are in module 08.
- The UI shows the info card from `inspect` (custom ids) or from `list_models` (curated, with live size fetched by inspect on demand), then confirms the download (module 10).

import re
import threading
from collections.abc import Callable
from datetime import UTC, datetime
from fnmatch import fnmatch
from pathlib import Path
from urllib.parse import quote

import httpx
from huggingface_hub import (
    HfApi,
    constants,
    scan_cache_dir,
    snapshot_download,
    try_to_load_from_cache,
)
from huggingface_hub.errors import HfHubHTTPError, RepositoryNotFoundError
from huggingface_hub.hf_api import ModelInfo
from pydantic import ValidationError

from ragson_server.infrastructure.catalogs.local_model_catalog import (
    LOCAL_MODEL_CATALOG,
    local_model_spec,
)
from ragson_server.infrastructure.catalogs.model_benchmark_catalog import model_benchmark
from ragson_server.infrastructure.catalogs.schemas import LocalModelSpec, ProviderCapability
from ragson_server.infrastructure.connections.errors import InvalidConnectionConfigurationError
from ragson_server.infrastructure.local_models.errors import (
    LocalModelDownloadError,
    LocalModelInspectionError,
)
from ragson_server.infrastructure.local_models.hardware import (
    estimate_local_model_hardware,
    local_model_hardware,
)
from ragson_server.infrastructure.local_models.schemas import (
    LocalModelInfo,
    LocalModelMarker,
    LocalModelState,
)
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

HUGGING_FACE_REPOSITORY_PATTERN = re.compile(
    r"^[A-Za-z0-9][A-Za-z0-9._-]*/[A-Za-z0-9][A-Za-z0-9._-]*$"
)
HUGGING_FACE_URL_TEMPLATE = "https://huggingface.co/{model_id}"
SUPPORTED_LIBRARIES = frozenset({"sentence-transformers", "transformers"})
CONFIG_FILENAME = "config.json"
BASE_ALLOW_PATTERNS = (
    "*.json",
    "*.txt",
    "*.model",
    "tokenizer*",
    "1_Pooling/*",
    "2_Normalize/*",
)
REMOTE_CODE_ALLOW_PATTERNS = ("*.py",)
PREFERRED_WEIGHT_SUFFIX = ".safetensors"
FALLBACK_WEIGHT_SUFFIX = ".bin"
REMOTE_CODE_SUFFIX = ".py"
BYTES_PER_MEGABYTE = 1_000_000
PROGRESS_POLL_INTERVAL_SECONDS = 1.0
CACHED_WEIGHT_FILENAMES = ("model.safetensors", "pytorch_model.bin")
CACHE_REPOSITORY_TEMPLATE = "models--{organization}--{name}"
CACHE_BLOBS_DIRECTORY = "blobs"
MODEL_REPOSITORY_TYPE = "model"


def validate_model_id(model_id: str) -> str:
    if not HUGGING_FACE_REPOSITORY_PATTERN.fullmatch(model_id):
        raise InvalidConnectionConfigurationError(
            f"'{model_id}' is not a valid Hugging Face model id (expected organization/name)"
        )
    return model_id


def _root_files_with_suffix(filenames: list[str], suffix: str) -> list[str]:
    return [filename for filename in filenames if "/" not in filename and filename.endswith(suffix)]


def _weight_filenames(filenames: list[str]) -> list[str]:
    preferred_weights = _root_files_with_suffix(filenames, PREFERRED_WEIGHT_SUFFIX)
    return preferred_weights or _root_files_with_suffix(filenames, FALLBACK_WEIGHT_SUFFIX)


def _allow_patterns(filenames: list[str], *, include_remote_code: bool) -> list[str]:
    remote_code_patterns = REMOTE_CODE_ALLOW_PATTERNS if include_remote_code else ()
    return [*BASE_ALLOW_PATTERNS, *remote_code_patterns, *_weight_filenames(filenames)]


def _is_allowed(filename: str, allow_patterns: list[str]) -> bool:
    return any(fnmatch(filename, pattern) for pattern in allow_patterns)


def _cache_blobs_directory(model_id: str) -> Path:
    organization, name = model_id.split("/", 1)
    repository_directory = CACHE_REPOSITORY_TEMPLATE.format(organization=organization, name=name)
    return Path(constants.HF_HUB_CACHE) / repository_directory / CACHE_BLOBS_DIRECTORY


def _downloaded_bytes(blobs_directory: Path) -> int:
    if not blobs_directory.exists():
        return 0
    return sum(blob.stat().st_size for blob in blobs_directory.iterdir() if blob.is_file())


def _poll_download_progress(
    blobs_directory: Path, progress: Callable[[int], None], finished: threading.Event
) -> None:
    while not finished.wait(PROGRESS_POLL_INTERVAL_SECONDS):
        progress(_downloaded_bytes(blobs_directory))


def _has_cached_weights(model_id: str) -> bool:
    has_cached_config = isinstance(try_to_load_from_cache(model_id, CONFIG_FILENAME), str)
    return has_cached_config and any(
        isinstance(try_to_load_from_cache(model_id, weight_filename), str)
        for weight_filename in CACHED_WEIGHT_FILENAMES
    )


def _curated_info(spec: LocalModelSpec) -> LocalModelInfo:
    return LocalModelInfo(
        model_id=spec.model_id,
        capability=spec.capability,
        display_name=spec.display_name,
        curated=True,
        dimensions=spec.dimensions,
        max_sequence_tokens=spec.max_sequence_tokens,
        size_bytes=spec.approximate_size_megabytes * BYTES_PER_MEGABYTE,
        size_is_approximate=True,
        languages=spec.languages,
        license=spec.license,
        description=spec.description,
        requires_remote_code=spec.requires_remote_code,
        supports_late_chunking=spec.supports_late_chunking,
        huggingface_url=HUGGING_FACE_URL_TEMPLATE.format(model_id=spec.model_id),
        hardware=local_model_hardware(
            parameter_count=spec.parameter_count,
            estimated_memory_megabytes=spec.estimated_memory_megabytes,
        ),
        benchmark=model_benchmark(spec.model_id),
    )


def _custom_info(model_id: str, capability: ProviderCapability) -> LocalModelInfo:
    return LocalModelInfo(
        model_id=model_id,
        capability=capability,
        display_name=model_id,
        curated=False,
        size_bytes=None,
        huggingface_url=HUGGING_FACE_URL_TEMPLATE.format(model_id=model_id),
        benchmark=model_benchmark(model_id),
    )


class LocalModelManager:
    def __init__(self, *, marker_directory: Path) -> None:
        self._marker_directory = marker_directory

    def list_models(self, capability: ProviderCapability | None = None) -> list[LocalModelInfo]:
        curated_infos = [_curated_info(spec) for spec in LOCAL_MODEL_CATALOG.values()]
        custom_infos = [
            _custom_info(marker.model_id, marker.capability)
            for marker in self._markers()
            if marker.model_id not in LOCAL_MODEL_CATALOG
        ]
        return [
            self._with_local_state(model_info)
            for model_info in [*curated_infos, *custom_infos]
            if capability is None or model_info.capability is capability
        ]

    def model_info(self, model_id: str, capability: ProviderCapability) -> LocalModelInfo:
        spec = local_model_spec(model_id)
        base_info = _curated_info(spec) if spec else _custom_info(model_id, capability)
        return self._with_local_state(base_info)

    def is_downloaded(self, model_id: str) -> bool:
        has_cached_config = isinstance(try_to_load_from_cache(model_id, CONFIG_FILENAME), str)
        return has_cached_config and self._marker_path(model_id).exists()

    def remote_code_accepted(self, model_id: str) -> bool:
        marker = self._read_marker(model_id)
        return marker is not None and marker.remote_code_accepted

    def inspect(self, model_id: str, capability: ProviderCapability) -> LocalModelInfo:
        validate_model_id(model_id)
        repository = self._repository_info(model_id)
        library_name = repository.library_name
        is_unsupported_library = (
            library_name is not None and library_name not in SUPPORTED_LIBRARIES
        )
        if is_unsupported_library:
            raise InvalidConnectionConfigurationError(
                f"{model_id} uses library '{library_name}'; only sentence-transformers or "
                "transformers models can run locally"
            )
        spec = local_model_spec(model_id)
        filenames = [sibling.rfilename for sibling in repository.siblings or []]
        allow_patterns = _allow_patterns(
            filenames, include_remote_code=bool(spec and spec.requires_remote_code)
        )
        download_size_bytes = sum(
            sibling.size or 0
            for sibling in repository.siblings or []
            if _is_allowed(sibling.rfilename, allow_patterns)
        )
        card_license = repository.card_data.license if repository.card_data else None
        ships_remote_code = any(filename.endswith(REMOTE_CODE_SUFFIX) for filename in filenames)
        parameter_count = repository.safetensors.total if repository.safetensors else None
        base_info = self.model_info(model_id, spec.capability if spec else capability)
        return base_info.model_copy(
            update={
                "size_bytes": download_size_bytes or base_info.size_bytes,
                "size_is_approximate": not download_size_bytes,
                "license": base_info.license or card_license,
                "requires_remote_code": base_info.requires_remote_code or ships_remote_code,
                "hardware": base_info.hardware or estimate_local_model_hardware(parameter_count),
            }
        )

    def ensure_downloadable(self, model_id: str, *, accept_remote_code: bool) -> None:
        validate_model_id(model_id)
        spec = local_model_spec(model_id)
        needs_unconfirmed_remote_code = bool(
            spec and spec.requires_remote_code and not accept_remote_code
        )
        if needs_unconfirmed_remote_code:
            raise InvalidConnectionConfigurationError(
                f"{model_id} runs custom code from its repository; confirm with "
                "accept_remote_code=true to download it"
            )

    def download(
        self,
        model_id: str,
        capability: ProviderCapability,
        *,
        accept_remote_code: bool,
        progress: Callable[[int], None],
    ) -> None:
        self.ensure_downloadable(model_id, accept_remote_code=accept_remote_code)
        spec = local_model_spec(model_id)
        needs_remote_code = bool(spec and spec.requires_remote_code)
        filenames = [
            sibling.rfilename for sibling in self._repository_info(model_id).siblings or []
        ]
        allow_patterns = _allow_patterns(filenames, include_remote_code=needs_remote_code)
        finished = threading.Event()
        progress_poller = threading.Thread(
            target=_poll_download_progress,
            args=(_cache_blobs_directory(model_id), progress, finished),
            daemon=True,
        )
        logger.info("local_model_download_started", model_id=model_id)
        progress_poller.start()
        try:
            snapshot_download(model_id, allow_patterns=allow_patterns)
            progress(_downloaded_bytes(_cache_blobs_directory(model_id)))
            self._write_marker(
                LocalModelMarker(
                    model_id=model_id,
                    capability=spec.capability if spec else capability,
                    remote_code_accepted=needs_remote_code,
                    downloaded_at=datetime.now(UTC),
                )
            )
        except (HfHubHTTPError, httpx.HTTPError, OSError) as error:
            raise LocalModelDownloadError(model_id=model_id, cause=str(error)) from error
        finally:
            finished.set()
            progress_poller.join()
        logger.info("local_model_download_completed", model_id=model_id)

    def delete(self, model_id: str) -> None:
        validate_model_id(model_id)
        cache = scan_cache_dir()
        cached_revisions = [
            revision.commit_hash
            for repository in cache.repos
            if repository.repo_id == model_id and repository.repo_type == MODEL_REPOSITORY_TYPE
            for revision in repository.revisions
        ]
        if cached_revisions:
            cache.delete_revisions(*cached_revisions).execute()
        self._marker_path(model_id).unlink(missing_ok=True)
        logger.info("local_model_deleted", model_id=model_id, revisions=len(cached_revisions))

    def adopt_existing_cache(self) -> int:
        adoptable_specs = [
            spec
            for spec in LOCAL_MODEL_CATALOG.values()
            if not spec.requires_remote_code
            and not self._marker_path(spec.model_id).exists()
            and _has_cached_weights(spec.model_id)
        ]
        for spec in adoptable_specs:
            self._write_marker(
                LocalModelMarker(
                    model_id=spec.model_id,
                    capability=spec.capability,
                    downloaded_at=datetime.now(UTC),
                )
            )
        if adoptable_specs:
            logger.info(
                "local_models_adopted_from_cache",
                model_ids=[spec.model_id for spec in adoptable_specs],
            )
        return len(adoptable_specs)

    def _with_local_state(self, model_info: LocalModelInfo) -> LocalModelInfo:
        is_ready = self.is_downloaded(model_info.model_id)
        return model_info.model_copy(
            update={
                "state": LocalModelState.READY if is_ready else LocalModelState.NOT_DOWNLOADED,
                "remote_code_accepted": self.remote_code_accepted(model_info.model_id),
            }
        )

    def _repository_info(self, model_id: str) -> ModelInfo:
        try:
            return HfApi().model_info(model_id, files_metadata=True)
        except RepositoryNotFoundError:
            raise InvalidConnectionConfigurationError(
                f"{model_id} was not found on Hugging Face"
            ) from None
        except (HfHubHTTPError, httpx.HTTPError, OSError) as error:
            raise LocalModelInspectionError(
                f"could not reach Hugging Face for {model_id}: {error}"
            ) from error

    def _marker_path(self, model_id: str) -> Path:
        return self._marker_directory / f"{quote(model_id, safe='')}.json"

    def _markers(self) -> list[LocalModelMarker]:
        if not self._marker_directory.exists():
            return []
        markers = [self._parse_marker(path) for path in self._marker_directory.glob("*.json")]
        return [marker for marker in markers if marker is not None]

    def _read_marker(self, model_id: str) -> LocalModelMarker | None:
        marker_path = self._marker_path(model_id)
        return self._parse_marker(marker_path) if marker_path.exists() else None

    def _parse_marker(self, marker_path: Path) -> LocalModelMarker | None:
        try:
            return LocalModelMarker.model_validate_json(marker_path.read_text(encoding="utf-8"))
        except (OSError, ValidationError):
            logger.warning("local_model_marker_unreadable", path=str(marker_path))
            return None

    def _write_marker(self, marker: LocalModelMarker) -> None:
        self._marker_directory.mkdir(parents=True, exist_ok=True)
        self._marker_path(marker.model_id).write_text(marker.model_dump_json(), encoding="utf-8")

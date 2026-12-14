from datetime import datetime
from enum import StrEnum

from ragson_sdk.core.schemas import FrozenModel
from ragson_server.infrastructure.catalogs.schemas import (
    LocalModelHardware,
    ModelBenchmark,
    ProviderCapability,
)


class LocalModelState(StrEnum):
    NOT_DOWNLOADED = "not_downloaded"
    DOWNLOADING = "downloading"
    READY = "ready"
    FAILED = "failed"


class LocalModelMarker(FrozenModel):
    model_id: str
    capability: ProviderCapability
    remote_code_accepted: bool = False
    downloaded_at: datetime


class LocalModelInfo(FrozenModel):
    model_id: str
    capability: ProviderCapability
    display_name: str
    curated: bool
    dimensions: int | None = None
    max_sequence_tokens: int | None = None
    size_bytes: int | None = None
    size_is_approximate: bool = True
    languages: str | None = None
    license: str | None = None
    description: str | None = None
    requires_remote_code: bool = False
    remote_code_accepted: bool = False
    supports_late_chunking: bool = False
    state: LocalModelState = LocalModelState.NOT_DOWNLOADED
    downloaded_bytes: int | None = None
    error: str | None = None
    huggingface_url: str
    hardware: LocalModelHardware | None = None
    benchmark: ModelBenchmark | None = None

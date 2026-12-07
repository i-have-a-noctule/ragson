from dataclasses import dataclass

from rag_server.config import Settings
from rag_server.infrastructure.local_models.local_model_manager import LocalModelManager


@dataclass(frozen=True, slots=True)
class ProviderBuildDependencies:
    settings: Settings
    local_models: LocalModelManager

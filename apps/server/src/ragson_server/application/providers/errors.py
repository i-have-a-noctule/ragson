from collections.abc import Sequence

from ragson_server.application.providers.role_schemas import ProviderRole
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability


class ProviderError(Exception):
    pass


class LocalModelInUseError(ProviderError):
    def __init__(self, *, model_id: str, roles: Sequence[ProviderRole]) -> None:
        self.model_id = model_id
        self.roles = tuple(roles)
        super().__init__(
            f"local model {model_id} is the default for {', '.join(sorted(roles))}; "
            "change those defaults before deleting it"
        )


class LocalModelDownloadInProgressError(ProviderError):
    def __init__(self, *, model_id: str) -> None:
        self.model_id = model_id
        super().__init__(f"local model {model_id} is still downloading")


class MissingProviderRoleError(ProviderError, ValueError):
    def __init__(self, *, role: ProviderRole) -> None:
        self.role = role
        super().__init__(f"no provider configured for role '{role}'; select one or set a default")


class CapabilityNotEnabledError(ProviderError, ValueError):
    def __init__(self, *, connection_id: str, capability: ProviderCapability) -> None:
        self.connection_id = connection_id
        self.capability = capability
        super().__init__(f"connection {connection_id} does not have capability '{capability}'")


class LiveModelListingError(ProviderError):
    pass


class RerankProbeFallbackError(ProviderError):
    pass


class ModelCannotCallToolsError(ProviderError, ValueError):
    def __init__(self, *, model: str) -> None:
        self.model = model
        super().__init__(f"{model} cannot call tools. Pick another language model in Models")


class ModelCannotReadImagesError(ProviderError, ValueError):
    def __init__(self, *, model: str) -> None:
        self.model = model
        super().__init__(f"{model} cannot read images. Pick a vision model in Models.")


class ModelNotFoundError(ProviderError, ValueError):
    def __init__(self, *, model: str, reason: str) -> None:
        self.model = model
        super().__init__(f"{reason} Check the model id, or pick one from the list.")


class MissingEmbeddingConnectionError(ProviderError):
    def __init__(self, *, model: str, provider_type: str) -> None:
        self.model = model
        self.provider_type = provider_type
        super().__init__(
            f"the default index embeds with {model}, and no {provider_type} connection embeds; "
            "add one in Models or make an index of another model the default"
        )

from pydantic import Field

from ragson_sdk.core.schemas import FrozenModel
from ragson_server.application.providers.role_schemas import MODEL_ID_MAX_LENGTH
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability


class LocalModelInspectRequest(FrozenModel):
    model_id: str = Field(min_length=1, max_length=MODEL_ID_MAX_LENGTH)
    capability: ProviderCapability


class LocalModelDownloadRequest(FrozenModel):
    model_id: str = Field(min_length=1, max_length=MODEL_ID_MAX_LENGTH)
    capability: ProviderCapability
    accept_remote_code: bool = False


class ChatGPTSignInRequest(FrozenModel):
    # Names the connection that signs in again. None starts a new one.
    connection_id: str | None = None


class ChatGPTSignInStart(FrozenModel):
    authorize_url: str

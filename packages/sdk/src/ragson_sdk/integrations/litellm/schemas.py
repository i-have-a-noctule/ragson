from array import array
from base64 import b64decode
from typing import Protocol

from pydantic import BaseModel, ConfigDict, Field, field_validator

from ragson_sdk.core.schemas import FrozenModel, JsonObject
from ragson_sdk.embeddings.schemas import EmbeddingVector

DEFAULT_PROXY_BYPASS_HOSTS = ("localhost", "127.0.0.1")
DEFAULT_RANDOM_SEED = 20261016


class LiteLLMCallArguments(FrozenModel):
    model: str
    keyword_arguments: JsonObject = Field(repr=False)
    secret_values: tuple[str, ...] = Field(repr=False)


class LiteLLMRuntimeConfig(FrozenModel):
    use_local_model_cost_map: bool = True
    use_local_anthropic_beta_headers: bool = True
    proxy_bypass_hosts: tuple[str, ...] = DEFAULT_PROXY_BYPASS_HOSTS


class ChatFunctionCallPayload(Protocol):
    name: str
    arguments: str | None


class ChatToolCallPayload(Protocol):
    id: str
    function: ChatFunctionCallPayload


class EmbeddingPayload(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    index: int
    embedding: EmbeddingVector

    @field_validator("embedding", mode="before")
    @classmethod
    def _decode_base64(cls, value: object) -> object:
        """A base64 vector holds 32-bit floats; any other answer is validated as it is."""
        if not isinstance(value, str):
            return value
        floats = array("f")
        floats.frombytes(b64decode(value, validate=True))
        return tuple(floats)


class RerankResultPayload(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    index: int
    relevance_score: float

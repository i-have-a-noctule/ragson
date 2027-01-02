from array import array
from base64 import b64decode
from typing import Protocol

from pydantic import BaseModel, ConfigDict, Field, field_validator

from ragson_sdk.core.schemas import FrozenModel, JsonObject
from ragson_sdk.embeddings.schemas import EmbeddingVector
from ragson_sdk.language_models.schemas import ToolChoice

DEFAULT_PROXY_BYPASS_HOSTS = ("localhost", "127.0.0.1")
DEFAULT_RANDOM_SEED = 20261016


class SubscriptionCallRules(FrozenModel):
    """How the calls that a subscription pays for differ from the calls of an API key."""

    name: str
    # The text of an error, by HTTP status, that says that the plan can run no more calls.
    plan_limit_pattern_by_status: dict[int, str]
    # The provider has no own error for its plan limit, so a rate limit that outlives every
    # attempt counts as one.
    rate_limit_is_plan_limit: bool = False
    conversation_header: str | None = None
    # None when the model takes every choice.
    tool_choices: tuple[ToolChoice, ...] | None = None


class LiteLLMCallArguments(FrozenModel):
    model: str
    keyword_arguments: JsonObject = Field(repr=False)
    secret_values: tuple[str, ...] = Field(repr=False)
    subscription: SubscriptionCallRules | None = None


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

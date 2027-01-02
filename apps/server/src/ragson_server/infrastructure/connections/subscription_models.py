"""The public model lists of the subscriptions, and the facts that models.dev adds."""

from collections.abc import Callable, Mapping
from datetime import UTC, datetime
from math import prod
from operator import ge, gt, le, lt
from typing import Annotated, Protocol, get_args

import httpx
from pydantic import (
    AliasPath,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    JsonValue,
    TypeAdapter,
)

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.language_models.schemas import ToolChoice
from ragson_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    SubscriptionModel,
    SubscriptionModelFacts,
)

MODELS_DEV_PATH = "/api.json"
OPENCODE_GO_MODELS_PATH = "/v1/models"
OLLAMA_CLOUD_MODELS_PATH = "/api/tags"
OLLAMA_CLOUD_BALANCE_PATH = "/api/balance"
OLLAMA_TOOLS_CAPABILITY = "tools"
CAPABILITY_BY_OPENCODE_TYPE = {
    "chat": ProviderCapability.LLM,
    "decision": ProviderCapability.DECISION,
    "embedding": ProviderCapability.EMBEDDING,
}
CAPABILITY_BY_OLLAMA_NAME = {
    "completion": ProviderCapability.LLM,
    "decision": ProviderCapability.DECISION,
    "embedding": ProviderCapability.EMBEDDING,
}
KNOWN_TOOL_CHOICES: tuple[ToolChoice, ...] = get_args(ToolChoice)


class SubscriptionModelsFetcher(Protocol):
    """A call with a key also checks the key: a refused one raises httpx.HTTPStatusError."""

    async def __call__(
        self,
        http_client: httpx.AsyncClient,
        *,
        origin: str,
        api_key: str | None,
        timeout_seconds: float,
    ) -> tuple[SubscriptionModel, ...]: ...


def _listed_price(price: object) -> float | None:
    """A cache write can cost more for a longer life. The shortest life is the default one.

    A price of another shape is unknown, because one odd price must not hide the whole list.
    """
    prices = list(price.values()) if isinstance(price, dict) else [price]
    return min((rate for rate in prices if isinstance(rate, int | float)), default=None)


DATE_COMPARISONS: Mapping[str, Callable[[str, str], bool]] = {
    "gte": ge,
    "gt": gt,
    "lte": le,
    "lt": lt,
}


def _applies_on(day: str, condition: JsonValue) -> bool:
    """A condition by hour never applies here, because the list is read once a day."""
    if not isinstance(condition, dict) or set(condition) != {"date"}:
        return False
    limits = condition["date"]
    return isinstance(limits, dict) and all(
        name in DATE_COMPARISONS and DATE_COMPARISONS[name](day, str(limit))
        for name, limit in limits.items()
    )


def _price_factor_of_today(multipliers: JsonValue) -> float:
    today = datetime.now(UTC).date().isoformat()
    rules = multipliers if isinstance(multipliers, list) else []
    return prod(
        factor
        for rule in rules
        if isinstance(rule, dict)
        and isinstance(factor := rule.get("factor"), int | float)
        and _applies_on(today, rule.get("when"))
    )


ListedPrice = Annotated[float | None, BeforeValidator(_listed_price)]


class _WireModel(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")


class _OpenCodeModel(_WireModel):
    id: str
    type: str | None = None
    context: int | None = Field(None, validation_alias=AliasPath("limit", "context"))
    input_price: ListedPrice = Field(
        None, validation_alias=AliasPath("cost", "text", "input", "price")
    )
    output_price: ListedPrice = Field(
        None, validation_alias=AliasPath("cost", "text", "output", "price")
    )
    cache_read_price: ListedPrice = Field(
        None, validation_alias=AliasPath("cost", "text", "input", "cache", "read")
    )
    cache_write_price: ListedPrice = Field(
        None, validation_alias=AliasPath("cost", "text", "input", "cache", "write")
    )
    price_multipliers: JsonValue = Field(None, validation_alias=AliasPath("cost", "multipliers"))
    supports_tools: bool | None = Field(
        None, validation_alias=AliasPath("capabilities", "tools", "supported")
    )
    accepts_temperature: bool | None = Field(
        None, validation_alias=AliasPath("capabilities", "temperature")
    )
    tool_choices: tuple[str, ...] | None = Field(
        None,
        validation_alias=AliasPath("api", "chat-completions", "capabilities", "tools", "choice"),
    )
    trains_on_data: bool | None = Field(None, validation_alias=AliasPath("go", "training"))


class _OpenCodeModelList(_WireModel):
    data: tuple[_OpenCodeModel, ...]


class _OllamaModel(_WireModel):
    model: str
    capabilities: tuple[str, ...] | None = None


class _OllamaModelList(_WireModel):
    models: tuple[_OllamaModel, ...]


class _ModelsDevModel(_WireModel):
    tool_call: bool | None = None
    temperature: bool | None = None
    context: int | None = Field(None, validation_alias=AliasPath("limit", "context"))
    input_price: ListedPrice = Field(None, validation_alias=AliasPath("cost", "input"))
    output_price: ListedPrice = Field(None, validation_alias=AliasPath("cost", "output"))
    cache_read_price: ListedPrice = Field(None, validation_alias=AliasPath("cost", "cache_read"))
    cache_write_price: ListedPrice = Field(None, validation_alias=AliasPath("cost", "cache_write"))


class _ModelsDevProvider(_WireModel):
    models: dict[str, _ModelsDevModel] = Field(default_factory=dict)


models_dev_file_adapter = TypeAdapter(dict[str, JsonValue])


def _bearer(api_key: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {api_key}"}


def _opencode_capability(model_type: str | None) -> ProviderCapability | None:
    if model_type is None:
        return ProviderCapability.LLM
    return CAPABILITY_BY_OPENCODE_TYPE.get(model_type)


def _ollama_capability(names: tuple[str, ...] | None) -> ProviderCapability | None:
    if not names:
        return ProviderCapability.LLM
    return next(
        (capability for name, capability in CAPABILITY_BY_OLLAMA_NAME.items() if name in names),
        None,
    )


def _known_tool_choices(listed_choices: tuple[str, ...] | None) -> tuple[ToolChoice, ...] | None:
    return (
        tuple(choice for choice in KNOWN_TOOL_CHOICES if choice in (listed_choices or ())) or None
    )


def _opencode_model(listed: _OpenCodeModel, capability: ProviderCapability) -> SubscriptionModel:
    factor = _price_factor_of_today(listed.price_multipliers)
    return SubscriptionModel(
        model_id=listed.id,
        capability=capability,
        context_window_tokens=listed.context,
        input_cost_per_million_tokens=_multiplied(listed.input_price, factor),
        output_cost_per_million_tokens=_multiplied(listed.output_price, factor),
        cache_read_cost_per_million_tokens=_multiplied(listed.cache_read_price, factor),
        cache_write_cost_per_million_tokens=_multiplied(listed.cache_write_price, factor),
        supports_tool_calling=listed.supports_tools,
        accepts_temperature=listed.accepts_temperature,
        tool_choices=_known_tool_choices(listed.tool_choices),
        trains_on_data=listed.trains_on_data,
    )


def _multiplied(price: float | None, factor: float) -> float | None:
    return None if price is None else price * factor


async def fetch_opencode_go_models(
    http_client: httpx.AsyncClient,
    *,
    origin: str,
    api_key: str | None,
    timeout_seconds: float,
) -> tuple[SubscriptionModel, ...]:
    """With a key, the list holds only the models that the workspace of the key can use."""
    response = await http_client.get(
        f"{origin}{OPENCODE_GO_MODELS_PATH}",
        headers=_bearer(api_key) if api_key is not None else None,
        timeout=timeout_seconds,
    )
    response.raise_for_status()
    return tuple(
        _opencode_model(listed, capability)
        for listed in _OpenCodeModelList.model_validate_json(response.content).data
        if (capability := _opencode_capability(listed.type)) is not None
    )


async def fetch_ollama_cloud_models(
    http_client: httpx.AsyncClient,
    *,
    origin: str,
    api_key: str | None,
    timeout_seconds: float,
) -> tuple[SubscriptionModel, ...]:
    """The list is public, so a key is checked with one free read of its balance."""
    if api_key is not None:
        balance = await http_client.get(
            f"{origin}{OLLAMA_CLOUD_BALANCE_PATH}",
            headers=_bearer(api_key),
            timeout=timeout_seconds,
        )
        balance.raise_for_status()
    response = await http_client.get(f"{origin}{OLLAMA_CLOUD_MODELS_PATH}", timeout=timeout_seconds)
    response.raise_for_status()
    return tuple(
        SubscriptionModel(
            model_id=listed.model,
            capability=capability,
            supports_tool_calling=(
                OLLAMA_TOOLS_CAPABILITY in listed.capabilities if listed.capabilities else None
            ),
        )
        for listed in _OllamaModelList.model_validate_json(response.content).models
        if (capability := _ollama_capability(listed.capabilities)) is not None
    )


def _facts_of_provider(content: bytes, provider_key: str) -> dict[str, SubscriptionModelFacts]:
    listed_provider = models_dev_file_adapter.validate_json(content).get(provider_key, {})
    return {
        model_id: SubscriptionModelFacts(
            context_window_tokens=listed.context,
            input_cost_per_million_tokens=listed.input_price,
            output_cost_per_million_tokens=listed.output_price,
            cache_read_cost_per_million_tokens=listed.cache_read_price,
            cache_write_cost_per_million_tokens=listed.cache_write_price,
            supports_tool_calling=listed.tool_call,
            accepts_temperature=listed.temperature,
        )
        for model_id, listed in _ModelsDevProvider.model_validate(listed_provider).models.items()
    }


async def fetch_models_dev_facts(
    http_client: httpx.AsyncClient, *, origin: str, provider_key: str, timeout_seconds: float
) -> Mapping[str, SubscriptionModelFacts]:
    """The file holds 7 MB of JSON, so it is read off the event loop."""
    response = await http_client.get(f"{origin}{MODELS_DEV_PATH}", timeout=timeout_seconds)
    response.raise_for_status()
    return await run_blocking(
        BlockingPool.FILES_AND_CPU, _facts_of_provider, response.content, provider_key
    )

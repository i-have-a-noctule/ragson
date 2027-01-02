from collections.abc import Iterable, Mapping

from pydantic import TypeAdapter

from ragson_sdk.core.schemas import FrozenModel, JsonObject
from ragson_sdk.integrations.litellm.runtime import get_litellm

details_adapter = TypeAdapter(dict[str, object])


class ModelCatalogEntry(FrozenModel):
    """What LiteLLM's model cost map says about one model."""

    model_id: str
    mode: str | None = None
    litellm_provider: str | None = None
    max_input_tokens: int | None = None
    input_cost_per_token: float | None = None
    output_cost_per_token: float | None = None
    cache_read_input_token_cost: float | None = None
    input_cost_per_query: float | None = None
    supports_function_calling: bool | None = None


def _number(value: object) -> float | None:
    return float(value) if isinstance(value, int | float) else None


def _entry_of(model_id: str, details: Mapping[str, object]) -> ModelCatalogEntry:
    mode = details.get("mode")
    litellm_provider = details.get("litellm_provider")
    max_input_tokens = details.get("max_input_tokens")
    supports_function_calling = details.get("supports_function_calling")
    return ModelCatalogEntry(
        model_id=model_id,
        mode=mode if isinstance(mode, str) else None,
        litellm_provider=litellm_provider if isinstance(litellm_provider, str) else None,
        max_input_tokens=max_input_tokens if isinstance(max_input_tokens, int) else None,
        input_cost_per_token=_number(details.get("input_cost_per_token")),
        output_cost_per_token=_number(details.get("output_cost_per_token")),
        cache_read_input_token_cost=_number(details.get("cache_read_input_token_cost")),
        input_cost_per_query=_number(details.get("input_cost_per_query")),
        supports_function_calling=(
            supports_function_calling if isinstance(supports_function_calling, bool) else None
        ),
    )


def _details_of(model_cost: Mapping[str, object], model_id: str) -> dict[str, object] | None:
    details = model_cost.get(model_id)
    if not isinstance(details, Mapping):
        return None
    return details_adapter.validate_python(details)


def known_model_ids() -> tuple[str, ...]:
    """Every model id LiteLLM's cost map lists."""
    model_cost = get_litellm().model_cost
    return tuple(model_id for model_id in model_cost if _details_of(model_cost, model_id))


def model_catalog_entry(model_ids: Iterable[str]) -> ModelCatalogEntry | None:
    """The entry of the first id the cost map lists, so a routed id can come before a bare one."""
    model_cost = get_litellm().model_cost
    for model_id in model_ids:
        details = _details_of(model_cost, model_id)
        if details is not None:
            return _entry_of(model_id, details)
    return None


def tool_calling_support(model_ids: Iterable[str]) -> bool | None:
    return _stated_support(model_ids, "supports_function_calling")


def vision_support(model_ids: Iterable[str]) -> bool | None:
    return _stated_support(model_ids, "supports_vision")


def _stated_support(model_ids: Iterable[str], feature: str) -> bool | None:
    """The first answer the cost map gives for these ids; None when no entry says."""
    model_cost = get_litellm().model_cost
    for model_id in model_ids:
        details = _details_of(model_cost, model_id) or {}
        is_supported = details.get(feature)
        if isinstance(is_supported, bool):
            return is_supported
    return None


def provider_model_ids(
    *, custom_llm_provider: str | None, listing_arguments: JsonObject
) -> list[str]:
    """Asks the provider endpoint for its models; blocking, because LiteLLM has no async form."""
    return get_litellm().get_valid_models(
        check_provider_endpoint=True,
        custom_llm_provider=custom_llm_provider,
        **listing_arguments,
    )

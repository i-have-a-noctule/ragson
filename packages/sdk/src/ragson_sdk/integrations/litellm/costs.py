from collections.abc import Mapping

from ragson_sdk.core.schemas import ModelPrice
from ragson_sdk.integrations.litellm.runtime import get_litellm

RESPONSE_COST_HIDDEN_PARAM = "response_cost"
BATCH_INPUT_COST_PER_TOKEN_FIELD = "input_cost_per_token_batches"
INPUT_COST_PER_TOKEN_FIELD = "input_cost_per_token"
COST_PROVIDER_FIELD = "litellm_provider"


def _is_mapped_model(routed_model: str) -> bool:
    model_cost_map = get_litellm().model_cost
    bare_model = routed_model.split("/", 1)[-1]
    return routed_model in model_cost_map or bare_model in model_cost_map


def reported_token_count(token_details: object, field_name: str) -> int:
    token_count = getattr(token_details, field_name, None)
    return token_count if isinstance(token_count, int) else 0


def reported_cost_usd(
    hidden_params: Mapping[str, object] | None, routed_model: str
) -> float | None:
    raw_cost = (hidden_params or {}).get(RESPONSE_COST_HIDDEN_PARAM)
    if not isinstance(raw_cost, int | float):
        return None
    is_unpriced_model = raw_cost == 0 and not _is_mapped_model(routed_model)
    if is_unpriced_model:
        return None
    return float(raw_cost)


def completion_cost_usd(
    hidden_params: Mapping[str, object] | None,
    routed_model: str,
    *,
    prompt_tokens: int,
    completion_tokens: int,
    connection_price: ModelPrice | None,
    cache_read_tokens: int = 0,
    cache_write_tokens: int = 0,
) -> float | None:
    """The price of the connection first: the user typed it for this endpoint."""
    has_token_counts = prompt_tokens > 0 or completion_tokens > 0
    if connection_price is not None and has_token_counts:
        connection_cost = connection_price.cost_usd(
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            cache_read_tokens=cache_read_tokens,
            cache_write_tokens=cache_write_tokens,
        )
        if connection_cost is not None:
            return connection_cost
    return reported_cost_usd(hidden_params, routed_model)


def batch_input_cost_per_token(routed_model: str) -> float | None:
    model_cost_map = get_litellm().model_cost
    bare_model = routed_model.split("/", 1)[-1]
    for model in (routed_model, bare_model):
        batch_price = model_cost_map.get(model, {}).get(BATCH_INPUT_COST_PER_TOKEN_FIELD)
        if isinstance(batch_price, int | float):
            return float(batch_price)
    return None


def listed_input_cost_usd(routed_model: str, prompt_tokens: int) -> float | None:
    """The listed price of a model that LiteLLM calls through another route than its own."""
    route, _, model = routed_model.partition("/")
    model_cost_map = get_litellm().model_cost
    for name in (routed_model, model.rsplit("/", maxsplit=1)[-1]):
        listed = model_cost_map.get(name, {})
        price = listed.get(INPUT_COST_PER_TOKEN_FIELD)
        # "fireworks_ai-embedding-models" is the cost provider of the route "fireworks_ai".
        is_own_price = str(listed.get(COST_PROVIDER_FIELD, "")).startswith(route)
        if is_own_price and isinstance(price, int | float):
            return float(price) * prompt_tokens
    return None

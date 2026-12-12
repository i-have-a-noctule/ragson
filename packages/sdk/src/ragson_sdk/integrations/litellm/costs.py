from collections.abc import Mapping

from ragson_sdk.core.schemas import ModelPrice
from ragson_sdk.integrations.litellm.runtime import get_litellm

RESPONSE_COST_HIDDEN_PARAM = "response_cost"
BATCH_INPUT_COST_PER_TOKEN_FIELD = "input_cost_per_token_batches"


def _is_mapped_model(routed_model: str) -> bool:
    model_cost_map = get_litellm().model_cost
    bare_model = routed_model.split("/", 1)[-1]
    return routed_model in model_cost_map or bare_model in model_cost_map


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
) -> float | None:
    """LiteLLM's cost first, so a mapped model keeps its cached-token rate."""
    litellm_cost = reported_cost_usd(hidden_params, routed_model)
    if litellm_cost is not None or connection_price is None:
        return litellm_cost
    return connection_price.cost_usd(
        prompt_tokens=prompt_tokens, completion_tokens=completion_tokens
    )


def batch_input_cost_per_token(routed_model: str) -> float | None:
    model_cost_map = get_litellm().model_cost
    bare_model = routed_model.split("/", 1)[-1]
    for model in (routed_model, bare_model):
        batch_price = model_cost_map.get(model, {}).get(BATCH_INPUT_COST_PER_TOKEN_FIELD)
        if isinstance(batch_price, int | float):
            return float(batch_price)
    return None

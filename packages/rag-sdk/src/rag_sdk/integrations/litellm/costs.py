from collections.abc import Mapping

from rag_sdk.integrations.litellm.runtime import get_litellm

RESPONSE_COST_HIDDEN_PARAM = "response_cost"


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

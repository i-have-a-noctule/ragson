import httpx
from pydantic import ValidationError

from ragson_server.infrastructure.catalogs.schemas import ProviderCapability
from ragson_server.infrastructure.connections.errors import ModelCatalogUnavailableError
from ragson_server.infrastructure.connections.schemas import (
    VercelAIGatewayCatalogEntry,
    VercelAIGatewayListedModel,
    VercelAIGatewayListedPricing,
    VercelAIGatewayModelListResponse,
)

VERCEL_AI_GATEWAY_API_BASE = "https://ai-gateway.vercel.sh/v1"
MODELS_PATH = "/models"
VERCEL_AI_GATEWAY_MODEL_CATALOG_URL = f"{VERCEL_AI_GATEWAY_API_BASE}{MODELS_PATH}"
KEY_VERIFYING_LISTING_PARAMETERS = {"include_availability": "true"}
TOOL_USE_TAG = "tool-use"
TOKENS_PER_MILLION = 1_000_000
VERCEL_AI_GATEWAY_MODEL_TYPE_BY_CAPABILITY: dict[ProviderCapability, str] = {
    ProviderCapability.LLM: "language",
    ProviderCapability.EMBEDDING: "embedding",
    ProviderCapability.RERANK: "reranking",
}


def _per_million(price_per_token: str | None) -> float | None:
    if price_per_token is None:
        return None
    try:
        return float(price_per_token) * TOKENS_PER_MILLION
    except ValueError:
        return None


def _catalog_entry(listed_model: VercelAIGatewayListedModel) -> VercelAIGatewayCatalogEntry:
    pricing = listed_model.pricing or VercelAIGatewayListedPricing()
    supports_tool_calling = None if listed_model.tags is None else TOOL_USE_TAG in listed_model.tags
    return VercelAIGatewayCatalogEntry(
        model_id=listed_model.id,
        model_type=listed_model.type,
        context_window_tokens=listed_model.context_window,
        input_cost_per_million_tokens=_per_million(pricing.input),
        output_cost_per_million_tokens=_per_million(pricing.output),
        supports_tool_calling=supports_tool_calling,
    )


async def fetch_vercel_ai_gateway_model_catalog(
    http_client: httpx.AsyncClient, *, timeout_seconds: float
) -> tuple[VercelAIGatewayCatalogEntry, ...]:
    try:
        response = await http_client.get(
            VERCEL_AI_GATEWAY_MODEL_CATALOG_URL, timeout=timeout_seconds
        )
        response.raise_for_status()
        model_list = VercelAIGatewayModelListResponse.model_validate_json(response.content)
    except (httpx.HTTPError, ValidationError) as error:
        raise ModelCatalogUnavailableError(reason=str(error)) from error
    return tuple(_catalog_entry(listed_model) for listed_model in model_list.data)


async def fetch_vercel_ai_gateway_model_ids(
    http_client: httpx.AsyncClient,
    *,
    api_key: str,
    api_base: str,
    model_type: str,
    timeout_seconds: float,
) -> list[str]:
    response = await http_client.get(
        f"{api_base.rstrip('/')}{MODELS_PATH}",
        params=KEY_VERIFYING_LISTING_PARAMETERS,
        headers={"Authorization": f"Bearer {api_key}"},
        timeout=timeout_seconds,
    )
    response.raise_for_status()
    model_list = VercelAIGatewayModelListResponse.model_validate_json(response.content)
    return [listed_model.id for listed_model in model_list.data if listed_model.type == model_type]

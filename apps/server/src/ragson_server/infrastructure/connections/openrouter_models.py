import httpx
from pydantic import BaseModel, ConfigDict, ValidationError

from ragson_server.infrastructure.connections.errors import ModelCatalogUnavailableError
from ragson_server.infrastructure.connections.schemas import OpenRouterModelInfo

OPENROUTER_API_BASE = "https://openrouter.ai/api/v1"
# /models lists chat models only unless output_modalities asks for another kind.
OPENROUTER_MODEL_CATALOG_URL = f"{OPENROUTER_API_BASE}/models"
OUTPUT_MODALITIES_PARAMETER = "output_modalities"
EVERY_OUTPUT_MODALITY = "all"
TOKENS_PER_MILLION = 1_000_000
# OpenRouter prices variable-cost routers as "-1" per token.
DYNAMIC_PRICE = -1.0


class _OpenRouterModel(BaseModel):
    model_config = ConfigDict(frozen=True)

    id: str


class _OpenRouterPricing(BaseModel):
    model_config = ConfigDict(frozen=True)

    prompt: str | None = None
    completion: str | None = None


class _ArtificialAnalysisScores(BaseModel):
    model_config = ConfigDict(frozen=True)

    intelligence_index: float | None = None


class _OpenRouterBenchmarks(BaseModel):
    model_config = ConfigDict(frozen=True)

    artificial_analysis: _ArtificialAnalysisScores | None = None


class _OpenRouterArchitecture(BaseModel):
    model_config = ConfigDict(frozen=True)

    output_modalities: tuple[str, ...] = ()


class _OpenRouterCatalogModel(BaseModel):
    model_config = ConfigDict(frozen=True)

    id: str
    pricing: _OpenRouterPricing | None = None
    benchmarks: _OpenRouterBenchmarks | None = None
    architecture: _OpenRouterArchitecture | None = None


class _OpenRouterCatalog(BaseModel):
    model_config = ConfigDict(frozen=True)

    data: tuple[_OpenRouterCatalogModel, ...]


class _OpenRouterModelList(BaseModel):
    model_config = ConfigDict(frozen=True)

    data: tuple[_OpenRouterModel, ...]


async def fetch_openrouter_model_ids(
    http_client: httpx.AsyncClient, *, api_key: str, output_modality: str, timeout_seconds: float
) -> list[str]:
    response = await http_client.get(
        OPENROUTER_MODEL_CATALOG_URL,
        params={OUTPUT_MODALITIES_PARAMETER: output_modality},
        headers={"Authorization": f"Bearer {api_key}"},
        timeout=timeout_seconds,
    )
    response.raise_for_status()
    model_list = _OpenRouterModelList.model_validate_json(response.content)
    return [model.id for model in model_list.data]


def _per_million(price_per_token: str | None) -> float | None:
    if price_per_token is None:
        return None
    try:
        price = float(price_per_token)
    except ValueError:
        return None
    return None if price == DYNAMIC_PRICE else price * TOKENS_PER_MILLION


def _model_info(model: _OpenRouterCatalogModel) -> OpenRouterModelInfo:
    pricing = model.pricing or _OpenRouterPricing()
    artificial_analysis = model.benchmarks.artificial_analysis if model.benchmarks else None
    return OpenRouterModelInfo(
        model_id=model.id,
        input_cost_per_million_tokens=_per_million(pricing.prompt),
        output_cost_per_million_tokens=_per_million(pricing.completion),
        intelligence_index=artificial_analysis.intelligence_index if artificial_analysis else None,
        output_modalities=model.architecture.output_modalities if model.architecture else (),
    )


async def fetch_openrouter_model_catalog(
    http_client: httpx.AsyncClient, *, timeout_seconds: float
) -> tuple[OpenRouterModelInfo, ...]:
    try:
        response = await http_client.get(
            OPENROUTER_MODEL_CATALOG_URL,
            params={OUTPUT_MODALITIES_PARAMETER: EVERY_OUTPUT_MODALITY},
            timeout=timeout_seconds,
        )
        response.raise_for_status()
        catalog = _OpenRouterCatalog.model_validate_json(response.content)
    except (httpx.HTTPError, ValidationError) as error:
        raise ModelCatalogUnavailableError(reason=str(error)) from error
    return tuple(_model_info(model) for model in catalog.data)

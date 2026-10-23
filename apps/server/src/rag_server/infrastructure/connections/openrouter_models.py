import httpx
from pydantic import BaseModel, ConfigDict, ValidationError

from rag_server.infrastructure.connections.errors import ModelCatalogUnavailableError
from rag_server.infrastructure.connections.schemas import OpenRouterModelInfo

OPENROUTER_API_BASE = "https://openrouter.ai/api/v1"
# litellm's OpenRouter listing calls /models, which lists chat models only.
OPENROUTER_EMBEDDING_MODELS_URL = f"{OPENROUTER_API_BASE}/embeddings/models"
OPENROUTER_MODEL_CATALOG_URL = f"{OPENROUTER_API_BASE}/models"
OPENROUTER_EVERY_OUTPUT_MODALITY = {"output_modalities": "all"}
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


class _OpenRouterCatalogModel(BaseModel):
    model_config = ConfigDict(frozen=True)

    id: str
    pricing: _OpenRouterPricing | None = None
    benchmarks: _OpenRouterBenchmarks | None = None


class _OpenRouterCatalog(BaseModel):
    model_config = ConfigDict(frozen=True)

    data: tuple[_OpenRouterCatalogModel, ...]


class _OpenRouterModelList(BaseModel):
    model_config = ConfigDict(frozen=True)

    data: tuple[_OpenRouterModel, ...]


def fetch_openrouter_embedding_model_ids(*, api_key: str, timeout_seconds: float) -> list[str]:
    response = httpx.get(
        OPENROUTER_EMBEDDING_MODELS_URL,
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
    )


def fetch_openrouter_model_catalog(*, timeout_seconds: float) -> tuple[OpenRouterModelInfo, ...]:
    try:
        response = httpx.get(
            OPENROUTER_MODEL_CATALOG_URL,
            params=OPENROUTER_EVERY_OUTPUT_MODALITY,
            timeout=timeout_seconds,
        )
        response.raise_for_status()
        catalog = _OpenRouterCatalog.model_validate_json(response.content)
    except (httpx.HTTPError, ValidationError) as error:
        raise ModelCatalogUnavailableError(reason=str(error)) from error
    return tuple(_model_info(model) for model in catalog.data)

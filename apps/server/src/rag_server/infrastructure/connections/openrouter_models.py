import httpx
from pydantic import BaseModel, ConfigDict

OPENROUTER_API_BASE = "https://openrouter.ai/api/v1"
# litellm's OpenRouter listing calls /models, which lists chat models only.
OPENROUTER_EMBEDDING_MODELS_URL = f"{OPENROUTER_API_BASE}/embeddings/models"


class _OpenRouterModel(BaseModel):
    model_config = ConfigDict(frozen=True)

    id: str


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

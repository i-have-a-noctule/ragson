import httpx
from pydantic import SecretStr, ValidationError

from ragson_sdk.core.redaction import redact_secrets
from ragson_sdk.integrations.chatgpt_plan.failures import plan_failure
from ragson_sdk.integrations.chatgpt_plan.schemas import (
    LISTED_VISIBILITY,
    OPENAI_API_BASE,
    ModelListResponse,
)
from ragson_sdk.language_models.errors import LanguageModelRequestError

MODELS_PATH = "/models"


async def fetch_chatgpt_plan_models(
    http_client: httpx.AsyncClient,
    *,
    access_token: SecretStr,
    timeout_seconds: float,
    api_base: str = OPENAI_API_BASE,
) -> list[str]:
    """The models that OpenAI shows to this account, in the order of OpenAI."""
    secrets = [access_token.get_secret_value()]
    try:
        response = await http_client.get(
            f"{api_base.rstrip('/')}{MODELS_PATH}",
            headers={"Authorization": f"Bearer {access_token.get_secret_value()}"},
            timeout=timeout_seconds,
        )
    except httpx.HTTPError as error:
        message = redact_secrets(str(error) or type(error).__name__, secrets)
        raise LanguageModelRequestError(
            f"ChatGPT subscription model list failed: {message}"
        ) from None
    if not response.is_success:
        raise (await plan_failure(response)).as_error(secrets=secrets)
    try:
        listing = ModelListResponse.model_validate_json(response.content)
    except ValidationError as error:
        raise LanguageModelRequestError(
            "the ChatGPT subscription model list is unreadable"
        ) from error
    return [model.slug for model in listing.models if model.visibility == LISTED_VISIBILITY]

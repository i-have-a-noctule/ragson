from functools import partial
from operator import attrgetter
from typing import Final, override

from pydantic import TypeAdapter, ValidationError

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.schemas import ModelPrice, ModelUsage
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.embeddings.errors import (
    EmbeddingAuthenticationError,
    EmbeddingRateLimitError,
    EmbeddingRequestError,
)
from ragson_sdk.embeddings.schemas import (
    EmbeddingBatch,
    EmbeddingInputType,
    EmbeddingModelName,
)
from ragson_sdk.integrations.litellm.costs import completion_cost_usd, listed_openai_input_cost_usd
from ragson_sdk.integrations.litellm.error_translation import translated_litellm_errors
from ragson_sdk.integrations.litellm.retries import call_with_retries
from ragson_sdk.integrations.litellm.runtime import get_litellm
from ragson_sdk.integrations.litellm.schemas import (
    DEFAULT_RANDOM_SEED,
    EmbeddingPayload,
    LiteLLMCallArguments,
)
from ragson_sdk.tracing.base import TracingRuntime

embedding_payloads_adapter = TypeAdapter(list[EmbeddingPayload])

OPENAI_ROUTE: Final = "openai"
AZURE_ROUTE: Final = "azure"
PLAIN_JSON_ROUTE: Final = "hosted_vllm"
API_BASE_ARGUMENT: Final = "api_base"
# How the plain JSON route reports an answer that holds no data.
NO_VECTORS_MESSAGE: Final = "Invalid response object"


def _vector_transport(call_arguments: LiteLLMCallArguments) -> LiteLLMCallArguments:
    """Keeps the vectors away from the OpenAI client, which inspects each float in Python.

    OpenAI and Azure document base64, where a vector is one string. Another server behind the
    OpenAI API may refuse that field, so it gets the same request as before on a route that only
    parses the JSON.
    """
    route, _, model = call_arguments.model.partition("/")
    arguments = call_arguments.keyword_arguments
    if route == AZURE_ROUTE or (route == OPENAI_ROUTE and not arguments.get(API_BASE_ARGUMENT)):
        return call_arguments.model_copy(
            update={"keyword_arguments": {**arguments, "encoding_format": "base64"}}
        )
    if route == OPENAI_ROUTE:
        return call_arguments.model_copy(update={"model": f"{PLAIN_JSON_ROUTE}/{model}"})
    return call_arguments


class LiteLLMEmbeddingModel(EmbeddingModel):
    name = EmbeddingModelName.LITELLM

    def __init__(
        self,
        *,
        call_arguments: LiteLLMCallArguments,
        display_model_name: str,
        batch_size: int,
        call_attempts: CallAttempts,
        random_seed: int = DEFAULT_RANDOM_SEED,
        connection_price: ModelPrice | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(batch_size=batch_size, tracing=tracing)
        self._call_arguments = call_arguments
        self._transport = _vector_transport(call_arguments)
        self._display_model_name = display_model_name
        self._call_attempts = call_attempts
        self._random_seed = random_seed
        self._connection_price = connection_price

    @property
    @override
    def model_name(self) -> str:
        return self._display_model_name

    @override
    async def _embed_batch(
        self, texts: tuple[str, ...], input_type: EmbeddingInputType
    ) -> EmbeddingBatch:
        with translated_litellm_errors(
            operation="embedding request",
            secret_values=self._call_arguments.secret_values,
            request_error_type=EmbeddingRequestError,
            rate_limit_error_type=EmbeddingRateLimitError,
            authentication_error_type=EmbeddingAuthenticationError,
        ):
            return await call_with_retries(
                partial(self._send, texts),
                call_attempts=self._call_attempts,
                random_seed=self._random_seed,
            )

    async def _send(self, texts: tuple[str, ...]) -> EmbeddingBatch:
        litellm = get_litellm()
        try:
            response = await litellm.aembedding(
                model=self._transport.model,
                input=list(texts),
                num_retries=0,
                **self._transport.keyword_arguments,
            )
        except litellm.APIConnectionError as error:
            # The provider answered, so the call is paid and a retry would pay it again.
            if NO_VECTORS_MESSAGE in str(error):
                raise EmbeddingRequestError("embedding response unreadable: no vectors") from None
            raise
        try:
            embeddings = embedding_payloads_adapter.validate_python(
                response.data, from_attributes=True
            )
        except ValidationError as error:
            raise EmbeddingRequestError(
                f"embedding response unreadable: {error.error_count()} errors"
            ) from None
        embeddings_in_input_order = sorted(embeddings, key=attrgetter("index"))
        reported_usage = getattr(response, "usage", None)
        prompt_tokens = reported_usage.prompt_tokens if reported_usage else 0
        return EmbeddingBatch(
            vectors=tuple(embedding.embedding for embedding in embeddings_in_input_order),
            usage=ModelUsage(
                prompt_tokens=prompt_tokens,
                cost_usd=self._cost_usd(response, prompt_tokens),
                calls=1,
            ),
        )

    def _cost_usd(self, response: object, prompt_tokens: int) -> float | None:
        cost = completion_cost_usd(
            getattr(response, "_hidden_params", None),
            self._transport.model,
            prompt_tokens=prompt_tokens,
            completion_tokens=0,
            connection_price=self._connection_price,
        )
        # LiteLLM lists its OpenAI prices only under the OpenAI route.
        if cost is None and self._transport.model != self._call_arguments.model:
            return listed_openai_input_cost_usd(self._call_arguments.model, prompt_tokens)
        return cost

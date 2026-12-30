from functools import partial
from operator import attrgetter
from typing import override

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
from ragson_sdk.integrations.litellm.costs import completion_cost_usd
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
        litellm = get_litellm()
        with translated_litellm_errors(
            operation="embedding request",
            secret_values=self._call_arguments.secret_values,
            request_error_type=EmbeddingRequestError,
            rate_limit_error_type=EmbeddingRateLimitError,
            authentication_error_type=EmbeddingAuthenticationError,
        ):
            response = await call_with_retries(
                partial(
                    litellm.aembedding,
                    model=self._call_arguments.model,
                    input=list(texts),
                    num_retries=0,
                    **self._call_arguments.keyword_arguments,
                ),
                call_attempts=self._call_attempts,
                random_seed=self._random_seed,
            )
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
                cost_usd=completion_cost_usd(
                    getattr(response, "_hidden_params", None),
                    self._call_arguments.model,
                    prompt_tokens=prompt_tokens,
                    completion_tokens=0,
                    connection_price=self._connection_price,
                ),
                calls=1,
            ),
        )

# pyright: reportUnknownMemberType=false
from collections.abc import Sequence

from pydantic import TypeAdapter
from sentence_transformers import SentenceTransformer
from typing_extensions import override

from rag_sdk.core.errors import ModelUnavailableError
from rag_sdk.core.lazy_loading import LazyLoadedModel
from rag_sdk.core.logging import get_logger
from rag_sdk.embeddings.base import EmbeddingModel
from rag_sdk.embeddings.errors import EmbeddingModelLoadError, EmbeddingRequestError
from rag_sdk.embeddings.schemas import (
    EmbeddingBatch,
    EmbeddingInputType,
    EmbeddingModelName,
    EmbeddingVector,
)
from rag_sdk.integrations.sentence_transformers.device_lock import TORCH_DEVICE_LOCK
from rag_sdk.tracing.base import TracingRuntime

logger = get_logger(__name__)

embedding_vector_adapter = TypeAdapter(EmbeddingVector)


def _with_prefix(texts: Sequence[str], prefix: str | None) -> list[str]:
    if not prefix:
        return list(texts)
    return [f"{prefix}{text}" for text in texts]


class SentenceTransformersEmbeddingModel(EmbeddingModel):
    name = EmbeddingModelName.SENTENCE_TRANSFORMERS

    def __init__(
        self,
        *,
        model_name: str,
        batch_size: int,
        query_prompt_name: str | None = None,
        query_prefix: str | None = None,
        document_prefix: str | None = None,
        trust_remote_code: bool = False,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(batch_size=batch_size, tracing=tracing)
        self._model_name = model_name
        self._query_prompt_name = query_prompt_name
        self._query_prefix = query_prefix
        self._document_prefix = document_prefix
        self._trust_remote_code = trust_remote_code
        self._model = LazyLoadedModel(load=self._load_model)

    @property
    @override
    def model_name(self) -> str:
        return self._model_name

    @override
    def _embed_batch(
        self, texts: tuple[str, ...], input_type: EmbeddingInputType
    ) -> EmbeddingBatch:
        is_query = input_type == "query"
        prefixed_texts = _with_prefix(
            texts, self._query_prefix if is_query else self._document_prefix
        )
        with TORCH_DEVICE_LOCK:
            try:
                embeddings = self._model.get().encode(
                    prefixed_texts,
                    prompt_name=self._query_prompt_name if is_query else None,
                    normalize_embeddings=True,
                    convert_to_numpy=False,
                )
            except (RuntimeError, ValueError) as error:
                raise EmbeddingRequestError(
                    f"local embedding model '{self._model_name}' failed to encode: {error}"
                ) from error
            return EmbeddingBatch(
                vectors=tuple(
                    embedding_vector_adapter.validate_python(embedding.tolist())
                    for embedding in embeddings
                )
            )

    def _load_model(self) -> SentenceTransformer:
        logger.info("local_embedding_model_loading", model_id=self._model_name)
        try:
            return SentenceTransformer(
                self._model_name,
                local_files_only=True,
                trust_remote_code=self._trust_remote_code,
            )
        except OSError as error:
            raise ModelUnavailableError(model_name=self._model_name) from error
        except (RuntimeError, ValueError, ImportError) as error:
            raise EmbeddingModelLoadError(model_name=self._model_name, cause=str(error)) from error

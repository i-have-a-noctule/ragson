# pyright: reportUnknownMemberType=false
from collections.abc import Generator, Sequence
from contextlib import contextmanager
from typing import TYPE_CHECKING, override

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.device_lock import TORCH_DEVICE_LOCK
from ragson_sdk.core.errors import ModelUnavailableError
from ragson_sdk.core.latency import start_measure_here
from ragson_sdk.core.lazy_loading import LOCAL_MODEL_IMPORT_LOCK, LazyLoadedModel
from ragson_sdk.core.logging import get_logger
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.embeddings.errors import (
    EmbeddingModelLoadError,
    EmbeddingRequestError,
)
from ragson_sdk.embeddings.schemas import (
    EmbeddingBatch,
    EmbeddingInputType,
    EmbeddingModelName,
    EmbeddingVector,
)
from ragson_sdk.integrations.sentence_transformers.late_chunking import (
    embedding_vector_adapter,
    passage_windows,
    pooled_passage_vectors,
)
from ragson_sdk.integrations.sentence_transformers.usage import LOCAL_MODEL_CALL
from ragson_sdk.tracing.base import TracingRuntime

if TYPE_CHECKING:
    from sentence_transformers import SentenceTransformer

logger = get_logger(__name__)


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
        supports_late_chunking: bool = False,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(batch_size=batch_size, tracing=tracing)
        self._model_name = model_name
        self._query_prompt_name = query_prompt_name
        self._query_prefix = query_prefix
        self._document_prefix = document_prefix
        self._trust_remote_code = trust_remote_code
        self._supports_late_chunking = supports_late_chunking
        self._model = LazyLoadedModel(load=self._load_model)

    @property
    @override
    def model_name(self) -> str:
        return self._model_name

    @property
    @override
    def supports_late_chunking(self) -> bool:
        return self._supports_late_chunking

    @override
    async def warm_up(self) -> None:
        await run_blocking(BlockingPool.LONG_JOB, self._model.get)

    async def _ensure_loaded(self) -> None:
        # Loaded before the measure starts, so the load never counts as embedding time.
        if not self._model.is_loaded:
            await self.warm_up()

    @override
    async def _embed_passages(self, passages: tuple[str, ...]) -> EmbeddingBatch:
        """One pool call per window, so a long build never blocks the other local models."""
        await self._ensure_loaded()
        windows = await run_blocking(BlockingPool.LOCAL_MODEL, self._passage_windows, passages)
        vectors: list[EmbeddingVector] = []
        for window in windows:
            vectors.extend(
                await run_blocking(BlockingPool.LOCAL_MODEL, self._window_vectors, window)
            )
        return EmbeddingBatch(vectors=tuple(vectors))

    def _passage_windows(self, passages: tuple[str, ...]) -> Sequence[tuple[str, ...]]:
        with self._encoding() as model:
            return passage_windows(model, passages, self._document_prefix or "")

    def _window_vectors(self, window: tuple[str, ...]) -> tuple[EmbeddingVector, ...]:
        has_no_neighbour = len(window) == 1
        if has_no_neighbour:
            return self._encoded(window, "document").vectors
        with self._encoding() as model:
            return pooled_passage_vectors(model, window, self._document_prefix or "")

    @contextmanager
    def _encoding(self) -> Generator["SentenceTransformer"]:
        with TORCH_DEVICE_LOCK:
            try:
                yield self._model.get()
            except (RuntimeError, ValueError) as error:
                raise EmbeddingRequestError(
                    f"local embedding model '{self._model_name}' failed to encode: {error}"
                ) from error

    @override
    async def _embed_batch(
        self, texts: tuple[str, ...], input_type: EmbeddingInputType
    ) -> EmbeddingBatch:
        await self._ensure_loaded()
        return await run_blocking(BlockingPool.LOCAL_MODEL, self._encoded, texts, input_type)

    def _encoded(self, texts: tuple[str, ...], input_type: EmbeddingInputType) -> EmbeddingBatch:
        start_measure_here("query_embedding")
        is_query = input_type == "query"
        prefixed_texts = _with_prefix(
            texts, self._query_prefix if is_query else self._document_prefix
        )
        with self._encoding() as model:
            embeddings = model.encode(
                prefixed_texts,
                prompt_name=self._query_prompt_name if is_query else None,
                normalize_embeddings=True,
                convert_to_numpy=False,
            )
            return EmbeddingBatch(
                vectors=tuple(
                    embedding_vector_adapter.validate_python(embedding.tolist())
                    for embedding in embeddings
                ),
                usage=LOCAL_MODEL_CALL,
            )

    def _load_model(self) -> "SentenceTransformer":
        logger.info("local_embedding_model_loading", model_id=self._model_name)
        try:
            # Deferred so a server that never embeds here does not load torch.
            with LOCAL_MODEL_IMPORT_LOCK:
                from sentence_transformers import SentenceTransformer  # noqa: PLC0415

            return SentenceTransformer(
                self._model_name,
                local_files_only=True,
                trust_remote_code=self._trust_remote_code,
            )
        except OSError as error:
            raise ModelUnavailableError(model_name=self._model_name) from error
        except (RuntimeError, ValueError, ImportError) as error:
            raise EmbeddingModelLoadError(model_name=self._model_name, cause=str(error)) from error

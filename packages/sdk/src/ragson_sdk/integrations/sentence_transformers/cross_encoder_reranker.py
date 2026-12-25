# pyright: reportUnknownMemberType=false
from typing import TYPE_CHECKING, override

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.device_lock import TORCH_DEVICE_LOCK
from ragson_sdk.core.errors import ModelUnavailableError
from ragson_sdk.core.latency import start_measure_here
from ragson_sdk.core.lazy_loading import LOCAL_MODEL_IMPORT_LOCK, LazyLoadedModel
from ragson_sdk.core.logging import get_logger
from ragson_sdk.core.ranking import unit_interval
from ragson_sdk.integrations.sentence_transformers.usage import LOCAL_MODEL_CALL
from ragson_sdk.reranking.base import Reranker
from ragson_sdk.reranking.errors import RerankingFailedError
from ragson_sdk.reranking.schemas import (
    PassageJudgment,
    PassageScoring,
    RerankerName,
    RerankRequest,
)
from ragson_sdk.tracing.base import TracingRuntime

if TYPE_CHECKING:
    from sentence_transformers import CrossEncoder

logger = get_logger(__name__)


class CrossEncoderReranker(Reranker):
    name = RerankerName.CROSS_ENCODER

    def __init__(self, *, model_name: str, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._model_name = model_name
        self._model = LazyLoadedModel(load=self._load_model)

    @property
    @override
    def model_name(self) -> str:
        return self._model_name

    @override
    async def warm_up(self) -> None:
        try:
            await run_blocking(BlockingPool.LONG_JOB, self._model.get)
        except (RuntimeError, ValueError) as error:
            raise RerankingFailedError(
                f"cross-encoder '{self._model_name}' failed to load: {error}"
            ) from error

    @override
    async def _score(self, request: RerankRequest) -> PassageScoring:
        # Loaded before the measure starts, so the load never counts as rerank time.
        if not self._model.is_loaded:
            await self.warm_up()
        return await run_blocking(BlockingPool.LOCAL_MODEL, self._predicted_scoring, request)

    def _predicted_scoring(self, request: RerankRequest) -> PassageScoring:
        start_measure_here("reranking")
        try:
            with TORCH_DEVICE_LOCK:
                relevance_probabilities = self._model.get().predict(
                    [(request.query, chunk.search_text) for chunk in request.chunks]
                )
        except (RuntimeError, ValueError) as error:
            raise RerankingFailedError(
                f"cross-encoder '{self._model_name}' failed to score: {error}"
            ) from error
        return PassageScoring(
            judgments={
                chunk.chunk_id: PassageJudgment(score=unit_interval(float(probability)))
                for chunk, probability in zip(request.chunks, relevance_probabilities, strict=True)
            },
            usage=LOCAL_MODEL_CALL,
        )

    def _load_model(self) -> "CrossEncoder":
        # Deferred so a server that never reranks here does not load torch.
        with LOCAL_MODEL_IMPORT_LOCK:
            from sentence_transformers import CrossEncoder  # noqa: PLC0415
            from torch.nn import Sigmoid  # noqa: PLC0415

        logger.info("local_rerank_model_loading", model_id=self._model_name)
        try:
            return CrossEncoder(self._model_name, local_files_only=True, activation_fn=Sigmoid())
        except OSError as error:
            raise ModelUnavailableError(model_name=self._model_name) from error

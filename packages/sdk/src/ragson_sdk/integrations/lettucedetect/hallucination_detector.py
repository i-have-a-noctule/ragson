# pyright: reportMissingTypeStubs=false, reportUnknownMemberType=false, reportUnknownVariableType=false, reportUnknownArgumentType=false
from collections.abc import Sequence
from typing import TYPE_CHECKING, override

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.device_lock import TORCH_DEVICE_LOCK
from ragson_sdk.core.errors import ModelUnavailableError
from ragson_sdk.core.lazy_loading import LOCAL_MODEL_IMPORT_LOCK, LazyLoadedModel
from ragson_sdk.evaluation.base import HallucinationDetector
from ragson_sdk.evaluation.errors import HallucinationDetectorError
from ragson_sdk.evaluation.schemas import (
    FlaggedSpan,
    HallucinationDetectionRequest,
    HallucinationDetectorName,
)
from ragson_sdk.tracing.base import TracingRuntime

if TYPE_CHECKING:
    from lettucedetect.models.inference import HallucinationDetector as LettuceDetectModel

TRANSFORMER_METHOD = "transformer"
SPAN_OUTPUT_FORMAT = "spans"


class LettuceDetectHallucinationDetector(HallucinationDetector):
    name = HallucinationDetectorName.LETTUCEDETECT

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
        await run_blocking(BlockingPool.LONG_JOB, self._model.get)

    @override
    async def _detect(self, request: HallucinationDetectionRequest) -> Sequence[FlaggedSpan]:
        # The load can download the weights, so it must not hold the thread of the local models.
        if not self._model.is_loaded:
            await run_blocking(BlockingPool.LONG_JOB, self._model.get)
        return await run_blocking(BlockingPool.LOCAL_MODEL, self._predicted_spans, request)

    def _predicted_spans(self, request: HallucinationDetectionRequest) -> Sequence[FlaggedSpan]:
        model = self._model.get()
        try:
            with TORCH_DEVICE_LOCK:
                raw_spans = model.predict(
                    context=list(request.context_texts),
                    question=request.question,
                    answer=request.answer,
                    output_format=SPAN_OUTPUT_FORMAT,
                )
        except (RuntimeError, ValueError) as error:
            raise HallucinationDetectorError(
                f"hallucination detector '{self._model_name}' failed: {error}"
            ) from error
        return [FlaggedSpan.model_validate(raw_span) for raw_span in raw_spans]

    def _load_model(self) -> "LettuceDetectModel":
        # Deferred so a server that never checks hallucinations does not load torch.
        with LOCAL_MODEL_IMPORT_LOCK:
            from lettucedetect.models.inference import (  # noqa: PLC0415
                HallucinationDetector as LettuceDetectModel,
            )

        try:
            return LettuceDetectModel(method=TRANSFORMER_METHOD, model_path=self._model_name)
        except OSError as error:
            raise ModelUnavailableError(model_name=self._model_name) from error
        except (RuntimeError, ValueError) as error:
            raise HallucinationDetectorError(
                f"failed to load hallucination detector '{self._model_name}': {error}"
            ) from error

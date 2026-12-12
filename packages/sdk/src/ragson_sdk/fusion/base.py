from abc import abstractmethod
from collections.abc import Iterable
from typing import ClassVar, final

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.component import Component
from ragson_sdk.core.ranking import ensure_unit_interval_scores, ranked_by_relevance
from ragson_sdk.fusion.schemas import FusionRequest, FusionResult, RankFusionConfig, RankFusionName
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.tracing.schemas import SpanRequest


class RankFusion(Component):
    family: ClassVar[str] = "fusion"
    name: ClassVar[RankFusionName]

    def __init__(self, *, config: RankFusionConfig, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._config = config

    @property
    def smoothing_constant(self) -> int | None:
        return None

    @final
    def fuse(self, request: FusionRequest) -> FusionResult:
        if not any(request.ranked_lists):
            return FusionResult(chunks=())
        with self._tracing.span(SpanRequest(name=self.span_name(self.name))):
            fused_chunks = ranked_by_relevance(self._fuse(request))
        ensure_unit_interval_scores(fused_chunks, component=self.span_name(self.name))
        return FusionResult(chunks=fused_chunks)

    @abstractmethod
    def _fuse(self, request: FusionRequest) -> Iterable[RetrievedChunk]: ...

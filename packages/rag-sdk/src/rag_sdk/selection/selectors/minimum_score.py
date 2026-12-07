from typing import ClassVar, override

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.selection.base import ContextSelector
from rag_sdk.selection.schemas import ContextSelectorName, MinimumScoreConfig
from rag_sdk.tracing.base import TracingRuntime


class MinimumScoreContextSelector(ContextSelector):
    name: ClassVar[ContextSelectorName] = ContextSelectorName.MINIMUM_SCORE

    def __init__(
        self, *, config: MinimumScoreConfig, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        self._config = config

    @override
    def _keeps(self, passage: RetrievedChunk) -> bool:
        return passage.score >= self._config.minimum_score

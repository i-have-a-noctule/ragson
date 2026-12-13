from typing import override

from ragson_sdk.chunking.base import LocalChunker
from ragson_sdk.chunking.schemas import ChunkerName, FixedSizeChunking, TextSection, TextSplit
from ragson_sdk.chunking.text_splitting import sliding_window_starts
from ragson_sdk.knowledge.schemas import ConceptDoc
from ragson_sdk.tracing.base import TracingRuntime


class FixedSizeChunker(LocalChunker):
    name = ChunkerName.FIXED_SIZE

    def __init__(self, *, config: FixedSizeChunking, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._config = config

    @override
    def _split_locally(self, concept: ConceptDoc) -> TextSplit:
        body = concept.body.strip()
        chunk_size = self._config.chunk_size
        window_starts = sliding_window_starts(len(body), chunk_size, self._config.chunk_overlap)
        return TextSplit(
            sections=tuple(
                TextSection(text=body[start : start + chunk_size]) for start in window_starts
            )
        )

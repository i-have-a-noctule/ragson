from typing_extensions import override

from rag_sdk.chunking.base import Chunker
from rag_sdk.chunking.schemas import ChunkerName, FixedSizeChunking, TextSection, TextSplit
from rag_sdk.chunking.text_splitting import sliding_window_starts
from rag_sdk.knowledge.schemas import ConceptDoc
from rag_sdk.tracing.base import TracingRuntime


class FixedSizeChunker(Chunker):
    name = ChunkerName.FIXED_SIZE

    def __init__(self, *, config: FixedSizeChunking, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._config = config

    @override
    def _split(self, concept: ConceptDoc) -> TextSplit:
        body = concept.body.strip()
        chunk_size = self._config.chunk_size
        window_starts = sliding_window_starts(len(body), chunk_size, self._config.chunk_overlap)
        return TextSplit(
            sections=tuple(
                TextSection(text=body[start : start + chunk_size]) for start in window_starts
            )
        )

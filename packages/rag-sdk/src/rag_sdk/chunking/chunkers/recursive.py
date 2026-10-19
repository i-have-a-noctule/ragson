from typing_extensions import override

from rag_sdk.chunking.base import Chunker
from rag_sdk.chunking.schemas import ChunkerName, RecursiveChunking, TextSection, TextSplit
from rag_sdk.chunking.text_splitting import RECURSIVE_SEPARATORS, split_recursively
from rag_sdk.knowledge.schemas import ConceptDoc
from rag_sdk.tracing.base import TracingRuntime


class RecursiveChunker(Chunker):
    name = ChunkerName.RECURSIVE

    def __init__(self, *, config: RecursiveChunking, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._config = config

    @override
    def _split(self, concept: ConceptDoc) -> TextSplit:
        pieces = split_recursively(
            concept.body.strip(),
            RECURSIVE_SEPARATORS,
            self._config.chunk_size,
            self._config.chunk_overlap,
        )
        return TextSplit(sections=tuple(TextSection(text=piece) for piece in pieces))

from typing import override

from ragson_sdk.chunking.base import LocalChunker
from ragson_sdk.chunking.schemas import ChunkerName, SentenceChunking, TextSection, TextSplit
from ragson_sdk.chunking.text_splitting import (
    SENTENCE_JOINER,
    sliding_window_starts,
    split_sentences,
)
from ragson_sdk.knowledge.schemas import ConceptDoc
from ragson_sdk.tracing.base import TracingRuntime


class SentenceChunker(LocalChunker):
    name = ChunkerName.SENTENCE

    def __init__(self, *, config: SentenceChunking, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._config = config

    @override
    def _split_locally(self, concept: ConceptDoc) -> TextSplit:
        sentences = split_sentences(concept.body)
        sentences_per_chunk = self._config.sentences_per_chunk
        window_starts = sliding_window_starts(
            len(sentences), sentences_per_chunk, self._config.sentence_overlap
        )
        return TextSplit(
            sections=tuple(
                TextSection(
                    text=SENTENCE_JOINER.join(sentences[start : start + sentences_per_chunk])
                )
                for start in window_starts
            )
        )

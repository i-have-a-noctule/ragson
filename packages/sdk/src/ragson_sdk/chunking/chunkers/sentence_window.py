from collections.abc import Sequence
from typing import override

from ragson_sdk.chunking.base import LocalChunker
from ragson_sdk.chunking.schemas import (
    MAXIMUM_CHUNK_SIZE_CHARACTERS,
    ChunkerName,
    SentenceWindowChunking,
    TextSection,
    TextSplit,
)
from ragson_sdk.chunking.text_splitting import SENTENCE_JOINER, split_sentences
from ragson_sdk.chunks.schemas import ParentPassage
from ragson_sdk.knowledge.schemas import ConceptDoc
from ragson_sdk.tracing.base import TracingRuntime


class SentenceWindowChunker(LocalChunker):
    name = ChunkerName.SENTENCE_WINDOW

    def __init__(
        self, *, config: SentenceWindowChunking, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        self._config = config

    @override
    def _split_locally(self, concept: ConceptDoc) -> TextSplit:
        sentences = split_sentences(concept.body)
        return TextSplit(
            sections=tuple(
                TextSection(
                    text=sentence,
                    parent=_window_around(sentences, position, self._config.window_sentences),
                )
                for position, sentence in enumerate(sentences)
            )
        )


def _window_around(
    sentences: Sequence[str], position: int, sentences_on_each_side: int
) -> ParentPassage | None:
    """The widest window that a store can keep; None when the sentence alone is over the limit."""
    for reach in range(sentences_on_each_side, -1, -1):
        first = max(0, position - reach)
        last = min(len(sentences) - 1, position + reach)
        window_text = SENTENCE_JOINER.join(sentences[first : last + 1])
        if len(window_text) <= MAXIMUM_CHUNK_SIZE_CHARACTERS:
            return ParentPassage(text=window_text, first_ordinal=first, last_ordinal=last)
    return None

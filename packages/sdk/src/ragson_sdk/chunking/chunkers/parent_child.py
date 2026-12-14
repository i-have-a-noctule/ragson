from typing import override

from ragson_sdk.chunking.base import LocalChunker
from ragson_sdk.chunking.schemas import ChunkerName, ParentChildChunking, TextSection, TextSplit
from ragson_sdk.chunking.text_splitting import RECURSIVE_SEPARATORS, split_recursively
from ragson_sdk.chunks.schemas import ParentPassage
from ragson_sdk.knowledge.schemas import ConceptDoc
from ragson_sdk.tracing.base import TracingRuntime

NO_OVERLAP = 0


class ParentChildChunker(LocalChunker):
    name = ChunkerName.PARENT_CHILD

    def __init__(
        self, *, config: ParentChildChunking, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        self._config = config

    @override
    def _split_locally(self, concept: ConceptDoc) -> TextSplit:
        sections: list[TextSection] = []
        for parent_text in _pieces(concept.body, self._config.parent_chunk_characters):
            child_texts = _pieces(parent_text, self._config.child_chunk_characters)
            parent = ParentPassage(
                text=parent_text,
                first_ordinal=len(sections),
                last_ordinal=len(sections) + len(child_texts) - 1,
            )
            sections.extend(TextSection(text=text, parent=parent) for text in child_texts)
        return TextSplit(sections=tuple(sections))


def _pieces(text: str, maximum_characters: int) -> list[str]:
    """Never an empty piece: the base would drop it and renumber the chunks a parent covers."""
    pieces = split_recursively(text.strip(), RECURSIVE_SEPARATORS, maximum_characters, NO_OVERLAP)
    return [piece.strip() for piece in pieces if piece.strip()]

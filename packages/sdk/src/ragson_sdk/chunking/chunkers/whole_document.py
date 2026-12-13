from typing import override

from ragson_sdk.chunking.base import LocalChunker
from ragson_sdk.chunking.schemas import ChunkerName, TextSection, TextSplit
from ragson_sdk.knowledge.schemas import ConceptDoc


class WholeDocumentChunker(LocalChunker):
    name = ChunkerName.WHOLE_DOC

    @override
    def _split_locally(self, concept: ConceptDoc) -> TextSplit:
        return TextSplit(sections=(TextSection(text=concept.body),))

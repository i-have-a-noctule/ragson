from typing_extensions import override

from rag_sdk.chunking.base import Chunker
from rag_sdk.chunking.schemas import ChunkerName, TextSection, TextSplit
from rag_sdk.knowledge.schemas import ConceptDoc


class WholeDocumentChunker(Chunker):
    name = ChunkerName.WHOLE_DOC

    @override
    def _split(self, concept: ConceptDoc) -> TextSplit:
        return TextSplit(sections=(TextSection(text=concept.body),))

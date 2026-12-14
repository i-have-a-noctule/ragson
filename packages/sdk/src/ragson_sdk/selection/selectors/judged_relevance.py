from typing import ClassVar, override

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.selection.base import ContextSelector
from ragson_sdk.selection.schemas import ContextSelectorName

IRRELEVANT_VERDICT = "irrelevant"


class JudgedRelevanceContextSelector(ContextSelector):
    name: ClassVar[ContextSelectorName] = ContextSelectorName.JUDGED_RELEVANCE

    @override
    def _keeps(self, passage: RetrievedChunk) -> bool:
        return passage.signals.evidence_verdict != IRRELEVANT_VERDICT

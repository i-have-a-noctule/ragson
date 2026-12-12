from collections.abc import Iterable, Sequence

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.selection.schemas import ParentExpansion


def with_parent_text(passages: Sequence[RetrievedChunk]) -> ParentExpansion:
    """Gives each matched chunk its parent text, and keeps one passage per parent."""
    expanded: list[RetrievedChunk] = []
    same_parent: list[RetrievedChunk] = []
    for passage in passages:
        if is_covered(passage, expanded):
            same_parent.append(passage)
        else:
            expanded.append(_expanded(passage))
    return ParentExpansion(passages=tuple(expanded), same_parent=tuple(same_parent))


def is_covered(passage: RetrievedChunk, kept_passages: Iterable[RetrievedChunk]) -> bool:
    return any(_covers(kept, passage) for kept in kept_passages)


def _covers(kept: RetrievedChunk, passage: RetrievedChunk) -> bool:
    if kept.parent is None:
        return False
    is_same_document = (
        kept.knowledge_base_id == passage.knowledge_base_id
        and kept.concept_path == passage.concept_path
    )
    return (
        is_same_document
        and kept.parent.first_ordinal <= passage.ordinal <= kept.parent.last_ordinal
    )


def _expanded(passage: RetrievedChunk) -> RetrievedChunk:
    if passage.parent is None:
        return passage
    return passage.model_copy(
        update={
            "text": passage.parent.text,
            "signals": passage.signals.model_copy(update={"matched_text": passage.text}),
        }
    )

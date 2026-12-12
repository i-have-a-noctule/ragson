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


def holds_whole_text(kept_passages: Iterable[RetrievedChunk], passage: RetrievedChunk) -> bool:
    """Windows overlap, so a match inside a kept window can still bring text the kept one lacks."""
    first_ordinal, last_ordinal = (
        (passage.parent.first_ordinal, passage.parent.last_ordinal)
        if passage.parent is not None
        else (passage.ordinal, passage.ordinal)
    )
    return any(
        kept.parent is not None
        and _is_same_document(kept, passage)
        and kept.parent.first_ordinal <= first_ordinal
        and last_ordinal <= kept.parent.last_ordinal
        for kept in kept_passages
    )


def _is_same_document(kept: RetrievedChunk, passage: RetrievedChunk) -> bool:
    return (
        kept.knowledge_base_id == passage.knowledge_base_id
        and kept.concept_path == passage.concept_path
    )


def _covers(kept: RetrievedChunk, passage: RetrievedChunk) -> bool:
    if kept.parent is None:
        return False
    return (
        _is_same_document(kept, passage)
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

from ragson_sdk.chunks.schemas import ParentPassage, RetrievedChunk
from ragson_sdk.selection.parent_expansion import holds_whole_text, is_covered


def window(ordinal: int, *, first: int, last: int) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=f"refunds.md::{ordinal}",
        knowledge_base_id="demo",
        concept_path="refunds.md",
        ordinal=ordinal,
        text=f"S{ordinal}.",
        content_hash=str(ordinal),
        parent=ParentPassage(text=f"S{first} to S{last}.", first_ordinal=first, last_ordinal=last),
        score=1.0,
    )


def test_a_window_that_reaches_further_is_not_held_by_the_window_that_covers_its_match():
    kept, further = window(5, first=2, last=8), window(8, first=5, last=11)

    assert is_covered(further, [kept])
    assert not holds_whole_text([kept], further)
    assert holds_whole_text([kept], window(4, first=2, last=7))


def test_a_chunk_of_another_document_is_never_held():
    other = window(4, first=3, last=5).model_copy(update={"concept_path": "travel.md"})

    assert not holds_whole_text([window(5, first=2, last=8)], other)

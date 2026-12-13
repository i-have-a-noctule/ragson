from ragson_sdk.chunks.schemas import ParentPassage, RetrievedChunk
from ragson_sdk.selection.parent_expansion import holds_whole_text, with_parent_text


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

    assert not holds_whole_text([kept], further)
    assert holds_whole_text([kept], window(4, first=2, last=7))


def test_a_chunk_of_another_document_is_never_held():
    other = window(4, first=3, last=5).model_copy(update={"concept_path": "travel.md"})

    assert not holds_whole_text([window(5, first=2, last=8)], other)


def test_parent_expansion_keeps_a_window_that_reaches_further_than_the_kept_one():
    kept, further = window(5, first=3, last=7), window(6, first=4, last=8)

    expansion = with_parent_text([kept, further])

    assert [passage.text for passage in expansion.passages] == ["S3 to S7.", "S4 to S8."]
    assert expansion.same_parent == ()


def test_parent_expansion_drops_a_window_the_kept_one_holds_whole():
    kept, inside = window(5, first=3, last=7), window(4, first=3, last=7)

    expansion = with_parent_text([kept, inside])

    assert [passage.chunk_id for passage in expansion.passages] == [kept.chunk_id]
    assert expansion.same_parent == (inside,)

import pytest

from ragson_sdk.chunks.schemas import Chunk, ConceptAttributes
from ragson_sdk.integrations.s3_vectors.vector_store import (
    MAXIMUM_FILTERABLE_METADATA_BYTES,
    MAXIMUM_METADATA_BYTES,
    ensure_within_limits,
)
from ragson_sdk.vector_stores.errors import ChunkTooLargeError, FilterableMetadataTooLargeError


def chunk_with(*, text="short", tags=()):
    return Chunk(
        chunk_id="chunk-1",
        knowledge_base_id="kb",
        concept_path="policies/travel.md",
        ordinal=0,
        text=text,
        content_hash="hash",
        concept=ConceptAttributes(tags=tags),
    )


def size_reported_for(chunk, error_type):
    with pytest.raises(error_type) as raised:
        ensure_within_limits(chunk)
    return raised.value.size_bytes


@pytest.mark.parametrize("character", ["x", "ñ"])
def test_a_chunk_is_accepted_up_to_the_exact_byte_limit(character):
    character_bytes = len(character.encode())
    overhead = (
        size_reported_for(chunk_with(text=character * 50_000), ChunkTooLargeError)
        - 50_000 * character_bytes
    )
    largest_text = character * ((MAXIMUM_METADATA_BYTES - overhead) // character_bytes)

    ensure_within_limits(chunk_with(text=largest_text))

    with pytest.raises(ChunkTooLargeError) as raised:
        ensure_within_limits(chunk_with(text=largest_text + character))
    assert raised.value.limit_bytes == MAXIMUM_METADATA_BYTES
    assert raised.value.concept_path == "policies/travel.md"
    assert "AWS S3 Vectors stores at most 40,960 bytes per chunk" in str(raised.value)
    assert "Choose a chunking strategy with a smaller chunk size" in str(raised.value)


def test_too_many_tags_name_the_filterable_limit_and_not_the_chunk_size():
    ensure_within_limits(chunk_with(tags=tuple(f"{number:040d}" for number in range(40))))

    with pytest.raises(FilterableMetadataTooLargeError) as raised:
        ensure_within_limits(chunk_with(tags=tuple(f"{number:040d}" for number in range(70))))

    assert raised.value.limit_bytes == MAXIMUM_FILTERABLE_METADATA_BYTES
    assert "2,048 bytes of filterable metadata" in str(raised.value)
    assert "Remove or shorten its tags" in str(raised.value)

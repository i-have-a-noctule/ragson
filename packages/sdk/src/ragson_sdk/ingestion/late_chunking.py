from collections.abc import Iterator, Sequence
from itertools import groupby
from operator import attrgetter

from ragson_sdk.chunking.schemas import ChunkingResult
from ragson_sdk.chunks.building import text_content_hash
from ragson_sdk.chunks.schemas import Chunk

HASH_SEPARATOR = "\n"


def with_document_hashes(results: Sequence[ChunkingResult]) -> tuple[ChunkingResult, ...]:
    """A late vector depends on the whole document, so one edit must change every chunk of it."""
    return tuple(_with_document_hash(result) for result in results)


def documents_of(chunks: Sequence[Chunk]) -> Iterator[tuple[Chunk, ...]]:
    """The chunks of each document, in order; a build lists them document by document."""
    for _, document_chunks in groupby(chunks, key=attrgetter("concept_path")):
        yield tuple(document_chunks)


def _with_document_hash(result: ChunkingResult) -> ChunkingResult:
    document_hash = text_content_hash(
        HASH_SEPARATOR.join(chunk.content_hash for chunk in result.chunks)
    )
    return result.model_copy(
        update={
            "chunks": tuple(
                chunk.model_copy(
                    update={
                        "content_hash": text_content_hash(
                            f"{chunk.content_hash}{HASH_SEPARATOR}{document_hash}"
                        )
                    }
                )
                for chunk in result.chunks
            )
        }
    )

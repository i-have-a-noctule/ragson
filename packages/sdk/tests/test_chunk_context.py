from pathlib import Path

import pytest

from ragson_sdk.answering.prompts import answer_prompt_request
from ragson_sdk.chunks.schemas import Chunk, RetrievedChunk
from ragson_sdk.ingestion.provider_batch_embedding import chunk_digest
from ragson_sdk.integrations.sqlite_fts5.lexical_store import SqliteFts5LexicalStore
from ragson_sdk.lexical.schemas import TextLanguage
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.lexical_stores.schemas import (
    LexicalDeletionRequest,
    LexicalSearchRequest,
    LexicalUpsertRequest,
)
from ragson_sdk.reranking.prompts import (
    MAXIMUM_PASSAGE_CHARACTERS,
    clipped_search_text,
    passage_prompt_request,
)
from ragson_sdk.testing.lexical_stores import FakeLexicalStore
from ragson_sdk.vector_stores.records import chunk_from_record, chunk_to_record

COLLECTION = "knowledge_base_demo"
CONTEXT = "The refund policy of the store."
CHUNK = Chunk(
    chunk_id="refunds.md::1",
    knowledge_base_id="demo",
    concept_path="refunds.md",
    ordinal=1,
    text="The limit is 30 days.",
    content_hash="hash",
    context=CONTEXT,
)
WITHOUT_CONTEXT = CHUNK.model_copy(update={"context": None})


async def found_ids(store: LexicalStore, query: str) -> list[str]:
    request = LexicalSearchRequest(collection=COLLECTION, query=query, top_k=5)
    return [found.chunk_id for found in await store.search(request)]


def test_the_search_text_is_the_text_when_there_is_no_context():
    assert CHUNK.search_text == f"{CONTEXT}\n\n{CHUNK.text}"
    assert WITHOUT_CONTEXT.search_text == CHUNK.text


def test_the_rerankers_read_the_context_and_the_answer_model_does_not():
    retrieved = RetrievedChunk(**CHUNK.model_dump(), score=1.0)

    assert passage_prompt_request("limit", [retrieved]).passages[0].text == CHUNK.search_text
    assert answer_prompt_request("limit", [retrieved]).passages[0].text == CHUNK.text


def test_a_record_keeps_the_context_and_a_batch_digest_covers_it():
    assert chunk_from_record(chunk_to_record(CHUNK)) == CHUNK
    assert chunk_digest([CHUNK]) != chunk_digest([WITHOUT_CONTEXT])


@pytest.mark.parametrize("store_kind", ["sqlite", "fake"])
async def test_bm25_finds_a_chunk_by_a_word_of_its_context_until_it_is_deleted(
    tmp_path: Path, store_kind: str
):
    store = (
        SqliteFts5LexicalStore(database_path=tmp_path / "lexical.sqlite3")
        if store_kind == "sqlite"
        else FakeLexicalStore()
    )
    await store.connect()
    await store.upsert(
        LexicalUpsertRequest(collection=COLLECTION, language=TextLanguage.ENGLISH, chunks=(CHUNK,))
    )
    found = await found_ids(store, "refund")
    await store.delete_chunks(
        LexicalDeletionRequest(collection=COLLECTION, chunk_ids=(CHUNK.chunk_id,))
    )

    assert found == [CHUNK.chunk_id]
    assert await found_ids(store, "refund") == []


def test_a_context_never_shortens_the_passage_that_a_reranker_reads():
    long_text = "a" * MAXIMUM_PASSAGE_CHARACTERS
    retrieved = RetrievedChunk(
        **CHUNK.model_copy(update={"text": f"{long_text} cut"}).model_dump(), score=1.0
    )

    assert clipped_search_text(retrieved) == f"{CONTEXT}\n\n{long_text}"

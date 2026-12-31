"""The promises of LexicalStore, on every store.

Catches:
- a raw BM25 value that leaves the range [0, 1], so a fusion with vector scores is wrong
- a question that misses a passage because of an accent
- an identifier with an underscore, or a quote in a question, that breaks the search
- a filter that runs after the cut to top_k, so a search returns too few passages
- a deleted passage that a search still finds
- a copy that loses passages, the language or the manifest
- a build that blocks every search of another connection
"""

import asyncio
from collections.abc import AsyncIterator, Callable, Coroutine, Sequence
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from datetime import UTC, datetime
from pathlib import Path

import pytest

from ragson_sdk.chunks.schemas import Chunk, ConceptAttributes, ConceptFilter
from ragson_sdk.integrations.elasticsearch.lexical_store import ElasticsearchLexicalStore
from ragson_sdk.integrations.opensearch.lexical_store import OpenSearchLexicalStore
from ragson_sdk.integrations.sqlite_fts5.lexical_store import SqliteFts5LexicalStore
from ragson_sdk.lexical.schemas import TextLanguage
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.lexical_stores.errors import LexicalStoreOperationError
from ragson_sdk.lexical_stores.schemas import (
    LexicalCollectionManifest,
    LexicalColumnWeights,
    LexicalCopyRequest,
    LexicalDeletionRequest,
    LexicalSearchRequest,
    LexicalUpsertRequest,
)
from ragson_testkit.store_backends import (
    LEXICAL_STORES,
    AddressOf,
    StoreBackend,
    every_server,
    every_store,
    one_connection_at_a_time,
)

MANIFEST = LexicalCollectionManifest(
    last_ingested_at=datetime(2026, 12, 29, 10, 30, tzinfo=UTC), language=TextLanguage.ENGLISH
)
OpenStore = Callable[[], AbstractAsyncContextManager[LexicalStore]]


CLIENTS: dict[str, Callable[[AddressOf, Path], LexicalStore]] = {
    "sqlite_fts5": lambda _, directory: SqliteFts5LexicalStore(
        database_path=directory / "lexical.sqlite3"
    ),
    "elasticsearch": lambda address_of, _: ElasticsearchLexicalStore(
        url=f"http://{address_of('elasticsearch', 9200)}"
    ),
    "opensearch": lambda address_of, _: OpenSearchLexicalStore(
        url=f"http://{address_of('opensearch', 9200)}"
    ),
}


@pytest.fixture(params=every_store(LEXICAL_STORES))
def open_store(request, stack, tmp_path: Path) -> OpenStore:
    @asynccontextmanager
    async def connected() -> AsyncIterator[LexicalStore]:
        client = CLIENTS[request.param.name](stack.address, tmp_path)
        with one_connection_at_a_time(request.param):
            await client.connect()
        try:
            yield client
        finally:
            await client.close()

    return connected


@pytest.fixture
async def store(open_store: OpenStore) -> AsyncIterator[LexicalStore]:
    async with open_store() as client:
        yield client


@pytest.fixture
async def new_collection(
    store: LexicalStore, unique_name: Callable[[str], str]
) -> AsyncIterator[Callable[[], str]]:
    names: list[str] = []

    def collection_name() -> str:
        names.append(unique_name("kb"))
        return names[-1]

    yield collection_name
    for name in names:
        await store.delete_collection(name)


@pytest.fixture
def collection(new_collection: Callable[[], str]) -> str:
    return new_collection()


def passage(
    chunk_id: str,
    text: str,
    *,
    concept_path: str = "policies/refunds.md",
    title: str | None = None,
    concept_type: str | None = None,
) -> Chunk:
    return Chunk(
        chunk_id=chunk_id,
        knowledge_base_id="refund_kb",
        concept_path=concept_path,
        ordinal=0,
        text=text,
        content_hash=f"hash of {text}",
        concept=ConceptAttributes(title=title, concept_type=concept_type),
    )


async def write(
    store: LexicalStore,
    collection: str,
    passages: Sequence[Chunk],
    language: TextLanguage = TextLanguage.ENGLISH,
) -> None:
    await store.upsert(
        LexicalUpsertRequest(
            collection=collection, language=language, chunks=tuple(passages), manifest=MANIFEST
        )
    )


async def found_ids(
    store: LexicalStore, collection: str, query: str, *, top_k: int = 10, **options: object
) -> list[str]:
    passages = await store.search(
        LexicalSearchRequest.model_validate(
            {"collection": collection, "query": query, "top_k": top_k, **options}
        )
    )
    return [found.chunk_id for found in passages]


async def test_a_missing_collection_reads_as_empty(store: LexicalStore, collection: str) -> None:
    assert await found_ids(store, collection, "refund") == []
    assert await store.describe_collection(collection) is None
    await store.delete_chunks(LexicalDeletionRequest(collection=collection, chunk_ids=("a#0",)))
    await store.clear_manifest(collection)
    await store.delete_collection(collection)


async def test_the_best_passage_scores_one_and_the_others_less(
    store: LexicalStore, collection: str
) -> None:
    await write(
        store,
        collection,
        [
            passage(
                "weak#0", "A long page about shipping, plants and offices names a refund once."
            ),
            passage("best#0", "Refund rules: a refund takes five days."),
            passage("other#0", "The office plants need water."),
        ],
    )

    found = await store.search(LexicalSearchRequest(collection=collection, query="refund", top_k=5))

    assert [chunk.chunk_id for chunk in found] == ["best#0", "weak#0"]
    assert found[0].score == 1
    assert 0 < found[1].score < 1


@pytest.mark.parametrize(
    ("language", "text", "question"),
    [
        (TextLanguage.SPANISH, "La devolución tarda cinco días.", "devolucion"),
        (TextLanguage.ENGLISH, "Refunds take five days.", "refund"),
        (TextLanguage.ENGLISH, "Set foo_bar to true.", "foo_bar"),
        (TextLanguage.ENGLISH, "Error E-4021 means no stock.", "E-4021"),
        (TextLanguage.NONE, "El café abre a las ocho.", "CAFÉ"),
    ],
    ids=["no_accent", "plural", "underscore", "code", "case"],
)
async def test_a_question_finds_the_passage_that_a_reader_expects(
    store: LexicalStore, collection: str, language: TextLanguage, text: str, question: str
) -> None:
    unrelated = passage("other#0", "Xylophone.")
    await write(store, collection, [passage("a#0", text), unrelated], language)

    assert await found_ids(store, collection, question) == ["a#0"]


@pytest.mark.parametrize(
    "question",
    ['refund "five days', "refund AND (", "refund* OR NOT", "refund: ^2 / \\", "¿refund?"],
)
async def test_the_signs_of_a_question_are_not_search_operators(
    store: LexicalStore, collection: str, question: str
) -> None:
    await write(store, collection, [passage("a#0", "A refund takes five days.")])

    assert await found_ids(store, collection, question) == ["a#0"]


async def test_a_question_with_no_word_finds_nothing(store: LexicalStore, collection: str) -> None:
    await write(store, collection, [passage("a#0", "A refund takes five days.")])

    assert await found_ids(store, collection, "?!") == []


async def test_a_filter_applies_before_the_cut_to_top_k(
    store: LexicalStore, collection: str
) -> None:
    drafts = [
        passage(f"draft-{number}#0", "refund refund refund", concept_type="draft")
        for number in range(5)
    ]
    policy = passage(
        "policy#0", "The long policy names the refund only once.", concept_type="policy"
    )
    await write(store, collection, [*drafts, policy])

    found = await found_ids(
        store,
        collection,
        "refund",
        top_k=1,
        concept_filter=ConceptFilter(concept_types=("policy",)),
    )

    assert found == ["policy#0"]


async def test_a_heavier_title_puts_the_passage_with_that_title_first(
    store: LexicalStore, collection: str
) -> None:
    await write(
        store,
        collection,
        [
            passage("text#0", "refund refund refund", title="Shipping"),
            passage("title#0", "It takes five days after the return.", title="Refund"),
        ],
    )

    by_title = await found_ids(
        store,
        collection,
        "refund",
        column_weights=LexicalColumnWeights(text=0.1, heading=0.1, title=10),
    )
    by_text = await found_ids(
        store,
        collection,
        "refund",
        column_weights=LexicalColumnWeights(text=10, heading=0.1, title=0.1),
    )

    assert (by_title, by_text) == (["title#0", "text#0"], ["text#0", "title#0"])


async def test_a_second_write_replaces_a_passage_and_a_delete_removes_it(
    store: LexicalStore, collection: str
) -> None:
    await write(store, collection, [passage("a#0", "Refunds."), passage("b#0", "Refund rules.")])

    await write(store, collection, [passage("a#0", "Shipping.")])
    after_the_second_write = await found_ids(store, collection, "refund")
    await store.delete_chunks(
        LexicalDeletionRequest(collection=collection, chunk_ids=("b#0", "gone#0"))
    )

    assert after_the_second_write == ["b#0"]
    assert await found_ids(store, collection, "refund") == []
    assert await found_ids(store, collection, "shipping") == ["a#0"]


async def test_a_passage_reads_back_exactly_as_it_was_written(
    store: LexicalStore, collection: str
) -> None:
    written = passage(
        "políticas/reembolsos.md#0",
        'Él dijo: "50 % off" \\ it\'s 5 € 🎩\n\trefund — 退款',
        concept_path="políticas/reembolsos.md",
        title='The "refund" rule',
        concept_type="policy",
    )
    await write(store, collection, [written])

    (found,) = await store.search(
        LexicalSearchRequest(collection=collection, query="refund", top_k=1)
    )

    assert Chunk.model_validate(found.model_dump(include=set(Chunk.model_fields))) == written


async def test_a_copy_replaces_the_target_and_keeps_the_manifest(
    store: LexicalStore, new_collection: Callable[[], str]
) -> None:
    source, target = new_collection(), new_collection()
    await write(store, source, [passage("a#0", "A refund."), passage("b#0", "A new refund rule.")])
    await write(store, target, [passage("old#0", "An old refund.")])

    await store.copy_collection(LexicalCopyRequest(source=source, target=target))

    copied = await store.describe_collection(target)
    assert sorted(await found_ids(store, target, "refund")) == ["a#0", "b#0"]
    assert copied is not None
    assert (copied.manifest, copied.chunk_count) == (MANIFEST, 2)


async def test_a_copy_of_a_large_index_keeps_every_passage(
    store: LexicalStore, new_collection: Callable[[], str]
) -> None:
    source, target = new_collection(), new_collection()
    await write(store, source, [passage(f"a#{number}", "A refund.") for number in range(300)])

    await store.copy_collection(LexicalCopyRequest(source=source, target=target))

    copied = await store.describe_collection(target)
    assert copied is not None
    assert (copied.manifest, copied.chunk_count) == (MANIFEST, 300)
    assert len(await found_ids(store, target, "refund", top_k=300)) == 300


async def test_an_unfinished_build_has_no_manifest(store: LexicalStore, collection: str) -> None:
    await write(store, collection, [passage("a#0", "A refund.")])

    await store.clear_manifest(collection)

    description = await store.describe_collection(collection)
    assert description is not None
    assert (description.manifest, description.chunk_count) == (None, 1)


async def test_the_listing_names_a_collection_until_its_delete(
    store: LexicalStore, collection: str
) -> None:
    await write(store, collection, [passage("a#0", "A refund.")])
    assert collection in await store.list_collections()

    await store.delete_collection(collection)

    assert collection not in await store.list_collections()
    assert await found_ids(store, collection, "refund") == []


async def test_a_second_connection_searches_while_the_first_one_writes(
    open_store: OpenStore, store: LexicalStore, collection: str
) -> None:
    await write(store, collection, [passage("a#0", "A refund.")])
    build = [passage(f"new-{number}#0", "Shipping is free.") for number in range(5_000)]

    async with open_store() as reader:
        answers = await answers_during(write(store, collection, build), reader, collection)

    assert answers == {("a#0",)}


async def answers_during(
    build: Coroutine[None, None, None], reader: LexicalStore, collection: str
) -> set[tuple[str, ...]]:
    running_build = asyncio.create_task(build)
    answers: set[tuple[str, ...]] = set()
    while not running_build.done():
        answers.add(tuple(await found_ids(reader, collection, "refund")))
    await running_build
    return answers


async def test_a_search_reads_only_its_own_collection(
    store: LexicalStore, new_collection: Callable[[], str]
) -> None:
    first, second = new_collection(), new_collection()
    await write(store, first, [passage("a#0", "A refund.")])
    await write(store, second, [passage("a#0", "Shipping.")])

    assert await found_ids(store, second, "refund") == []


@pytest.mark.parametrize("backend", every_server(LEXICAL_STORES))
async def test_a_connection_to_a_store_that_is_down_fails(
    backend: StoreBackend, closed_address: AddressOf, tmp_path: Path
) -> None:
    client = CLIENTS[backend.name](closed_address, tmp_path)

    with pytest.raises(LexicalStoreOperationError):
        await client.connect()

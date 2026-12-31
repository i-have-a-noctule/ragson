"""The start of a server that finds an index with its old, cut name.

Catches:
- an index that disappears after an upgrade, so the user pays for its embeddings again
- an old copy that replaces the index which the user built again under the new name
- keyword search that loses its copy of a moved index
- a keyword copy that a stop interrupted and that the next start takes for a complete one
- the entity graph of a moved index that stays in the stores for ever
- an index that shows in the list of another embedding model
"""

from collections.abc import Callable

import pytest

from ragson_sdk.integrations.qdrant.vector_store import QdrantVectorStore
from ragson_sdk.integrations.sqlite_fts5.lexical_store import SqliteFts5LexicalStore
from ragson_sdk.lexical.schemas import TextLanguage
from ragson_sdk.lexical_stores.schemas import LexicalCopyRequest, LexicalUpsertRequest
from ragson_sdk.vector_stores.naming import (
    EntityGraphNames,
    collection_name_for,
    entity_graph_names_for,
    lexical_collection_name_for,
)
from ragson_sdk.vector_stores.schemas import (
    ChunkFetchRequest,
    CollectionCopyRequest,
    VectorUpsertRequest,
)
from ragson_server.infrastructure.app_database.schemas import EntityGraphRecord
from ragson_server.infrastructure.app_database.sql.app_database import SqlAppDatabase
from ragson_testkit.server import RunningServer
from ragson_testkit.waiting import wait_until
from ragson_testkit.wiremock import Lane

EMBEDDING_MODEL = "topic-embedding"
VECTOR_STORE = "env:qdrant"
INDEX_ID = "sentence-window-1"
SENTENCE_WINDOW = {"chunker": "sentence_window", "window_sentences": 1}
# The first 8 characters of the MD5 of the index id: all that the old name kept of an index.
OLD_INDEX_DIGEST = "f3ede13e"
MODEL_WITH_THE_SAME_FIRST_DIGEST_CHARACTER = "embed-v4"


def graph_names_of(knowledge_base_id: str) -> EntityGraphNames:
    return entity_graph_names_for(f"old_{knowledge_base_id[-8:]}")


async def leave_an_old_graph(
    server: RunningServer, vector_store: QdrantVectorStore, knowledge_base_id: str
) -> None:
    """Stores the entity graph that an older version built, under the cut name of its index."""
    graph = graph_names_of(knowledge_base_id)
    await vector_store.copy_collection(
        CollectionCopyRequest(
            source=collection_name_for(knowledge_base_id, EMBEDDING_MODEL, INDEX_ID),
            target=graph.facts_collection,
            index_id=INDEX_ID,
        )
    )
    app_database = SqlAppDatabase.for_sqlite(database_path=server.data_directory / "rag.sqlite3")
    await app_database.connect()
    await app_database.entity_graphs.save_graph(
        EntityGraphRecord(
            graph_id=graph.graph_id,
            knowledge_base_id=knowledge_base_id,
            index_id=INDEX_ID,
            embedding_model=EMBEDDING_MODEL,
            vector_store_connection_id=VECTOR_STORE,
            graph_store_connection_id="env:memgraph",
        )
    )
    await app_database.close()


@pytest.fixture
def knowledge_base_id(unique_name: Callable[[str], str]) -> str:
    """37 characters, so the name of an index keeps one character of the model digest."""
    return unique_name("refund_policies_of_the_shops")


@pytest.fixture
def server(start_server, knowledge_base_id: str) -> RunningServer:
    server = start_server({})
    server.publish_documents(knowledge_base_id, {"refunds.md": "Refunds take five days."})
    server.build_index(knowledge_base_id)
    server.build_index(knowledge_base_id, chunking=SENTENCE_WINDOW)
    return server


@pytest.fixture
async def vector_store(stack):
    store = QdrantVectorStore(url=f"http://{stack.address('qdrant', 6333)}")
    await store.connect()
    yield store
    await store.close()


@pytest.fixture
async def old_collection(
    server: RunningServer, knowledge_base_id: str, vector_store: QdrantVectorStore
) -> str:
    """Gives the index its old name and an entity graph, as an older version left them."""
    server.stop()
    current = collection_name_for(knowledge_base_id, EMBEDDING_MODEL, INDEX_ID)
    old = f"{collection_name_for(knowledge_base_id, EMBEDDING_MODEL)[:54]}_{OLD_INDEX_DIGEST}"
    await leave_an_old_graph(server, vector_store, knowledge_base_id)
    await vector_store.copy_collection(
        CollectionCopyRequest(source=current, target=old, index_id=INDEX_ID)
    )
    await vector_store.delete_collection(current)
    lexical_store = SqliteFts5LexicalStore(database_path=server.data_directory / "lexical.sqlite3")
    await lexical_store.connect()
    current_lexical = lexical_collection_name_for(current, VECTOR_STORE)
    await lexical_store.copy_collection(
        LexicalCopyRequest(
            source=current_lexical, target=lexical_collection_name_for(old, VECTOR_STORE)
        )
    )
    await lexical_store.delete_collection(current_lexical)
    await lexical_store.close()
    return old


async def restart_and_wait_for_the_move(
    server: RunningServer, vector_store: QdrantVectorStore, old_collection: str
) -> None:
    server.restart()
    await wait_until_gone(vector_store, old_collection)


async def collections_of(vector_store: QdrantVectorStore, knowledge_base_id: str) -> list[str]:
    prefix = f"knowledge_base_{knowledge_base_id}"
    return sorted(
        collection
        for collection in await vector_store.list_collections()
        if collection.startswith(prefix)
    )


async def wait_until_gone(vector_store: QdrantVectorStore, collection: str) -> None:
    async def is_gone() -> bool:
        return collection not in await vector_store.list_collections()

    await wait_until(is_gone, waits_for=f"the delete of {collection}")


def sources_of(server: RunningServer, knowledge_base_id: str) -> list[str]:
    answer = server.ask(knowledge_base_id, strategy="hybrid_bm25", index_id=INDEX_ID)
    answer.raise_for_status()
    return [chunk["concept_path"] for chunk in answer.json()["chunks"]]


async def test_an_index_with_a_cut_name_answers_after_the_upgrade_and_pays_nothing(
    server: RunningServer,
    lane: Lane,
    knowledge_base_id: str,
    vector_store: QdrantVectorStore,
    old_collection: str,
):
    texts_embedded_before = len(lane.requests_to("embeddings"))

    await restart_and_wait_for_the_move(server, vector_store, old_collection)

    assert len(lane.requests_to("embeddings")) == texts_embedded_before
    assert sources_of(server, knowledge_base_id) == ["refunds.md.md"]


async def test_a_keyword_copy_that_a_stop_interrupted_starts_again(
    server: RunningServer,
    knowledge_base_id: str,
    vector_store: QdrantVectorStore,
    old_collection: str,
):
    [chunk] = await vector_store.fetch(ChunkFetchRequest(collection=old_collection))
    current = collection_name_for(knowledge_base_id, EMBEDDING_MODEL, INDEX_ID)
    lexical_store = SqliteFts5LexicalStore(database_path=server.data_directory / "lexical.sqlite3")
    await lexical_store.connect()
    await lexical_store.upsert(
        LexicalUpsertRequest(
            collection=lexical_collection_name_for(current, VECTOR_STORE),
            language=TextLanguage.ENGLISH,
            chunks=(chunk,),
        )
    )
    await lexical_store.close()

    await restart_and_wait_for_the_move(server, vector_store, old_collection)

    assert sources_of(server, knowledge_base_id) == ["refunds.md.md"]


async def test_an_index_built_again_under_the_new_name_stays(
    server: RunningServer,
    knowledge_base_id: str,
    vector_store: QdrantVectorStore,
    old_collection: str,
):
    current = collection_name_for(knowledge_base_id, EMBEDDING_MODEL, INDEX_ID)
    await vector_store.copy_collection(
        CollectionCopyRequest(source=old_collection, target=current, index_id=INDEX_ID)
    )
    chunk = (await vector_store.fetch(ChunkFetchRequest(collection=current)))[0]
    await vector_store.upsert(
        VectorUpsertRequest(
            collection=current,
            chunks=(chunk.model_copy(update={"text": "Refunds take six days."}),),
            vectors=((1, 0, 0.1),),
        )
    )

    await restart_and_wait_for_the_move(server, vector_store, old_collection)

    [kept] = await vector_store.fetch(ChunkFetchRequest(collection=current))
    assert kept.text == "Refunds take six days."
    assert sources_of(server, knowledge_base_id) == ["refunds.md.md"]


async def test_a_second_start_changes_nothing(
    server: RunningServer,
    knowledge_base_id: str,
    vector_store: QdrantVectorStore,
    old_collection: str,
):
    await restart_and_wait_for_the_move(server, vector_store, old_collection)
    collections = await collections_of(vector_store, knowledge_base_id)
    server.stop()
    # A start deletes the old graphs after its last move, so this one shows that it finished.
    await leave_an_old_graph(server, vector_store, knowledge_base_id)

    server.restart()
    await wait_until_gone(vector_store, graph_names_of(knowledge_base_id).facts_collection)

    assert await collections_of(vector_store, knowledge_base_id) == collections
    assert sources_of(server, knowledge_base_id) == ["refunds.md.md"]


def test_the_list_of_one_model_hides_the_indexes_of_another_model(
    running_server: RunningServer, knowledge_base_id: str
):
    running_server.publish_documents(knowledge_base_id, {"refunds.md": "Refunds take five days."})
    running_server.build_index(knowledge_base_id, chunking=SENTENCE_WINDOW)

    indexes = running_server.client.get(
        f"/knowledge-bases/{knowledge_base_id}/indexes",
        params={
            "embedding_connection_id": "env:openai_compatible",
            "embedding_model": MODEL_WITH_THE_SAME_FIRST_DIGEST_CHARACTER,
        },
    )

    assert indexes.json() == []

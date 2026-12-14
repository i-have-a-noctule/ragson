import asyncio

from ragson_sdk.chunking.schemas import RecursiveChunking
from ragson_sdk.core.progress import ProgressUpdate
from ragson_sdk.ingestion.schemas import (
    INGESTION_STEP_CHUNKING,
    INGESTION_STEP_EMBEDDING,
    INGESTION_STEP_LINKING,
)
from ragson_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME
from ragson_server.application.indexes import service as index_service
from ragson_server.application.indexes.registry import IndexBuildRegistry
from ragson_server.application.indexes.schemas import IndexBuild, IndexStatus
from tests.conftest import (
    DEMO_KNOWLEDGE_BASE_ID,
    FAKE_CONNECTION_ID,
    fake_vector_store_target,
    write_demo_bundle,
)
from tests.test_api_e2e import make_client, wait_for_index_builds

RECURSIVE_CHUNKING = {"chunker": "recursive", "chunk_size": 120, "chunk_overlap": 20}


async def wait_until(release: asyncio.Event) -> None:
    await release.wait()


async def test_a_building_index_lists_its_progress():
    registry = IndexBuildRegistry()
    release = asyncio.Event()
    build = IndexBuild(
        knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID,
        index_id="recursive-120-20",
        embedding_model=FAKE_EMBEDDINGS_MODEL_NAME,
        vector_store_connection_id=FAKE_CONNECTION_ID,
        chunking=RecursiveChunking(chunk_size=120, chunk_overlap=20),
        progress=ProgressUpdate(step=INGESTION_STEP_EMBEDDING, done=340, total=1200),
    )
    registry.track(build, wait_until(release))

    [index] = await index_service.list_indexes(
        DEMO_KNOWLEDGE_BASE_ID,
        fake_vector_store_target(),
        FAKE_EMBEDDINGS_MODEL_NAME,
        registry,
        default_embedding_model=FAKE_EMBEDDINGS_MODEL_NAME,
    )
    release.set()

    assert index.status is IndexStatus.BUILDING
    assert index.progress == ProgressUpdate(step=INGESTION_STEP_EMBEDDING, done=340, total=1200)


async def test_an_index_build_reports_chunk_counts_and_clears_them_when_ready(tmp_path, mocker):
    recorded = mocker.patch.object(
        index_service,
        "_record_build_progress",
        side_effect=index_service._record_build_progress,  # pyright: ignore[reportPrivateUsage]
    )
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path)
    with client:
        client.post(
            f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes",
            json={"chunking": RECURSIVE_CHUNKING},
        )
        indexes = wait_for_index_builds(client, DEMO_KNOWLEDGE_BASE_ID)

    updates: list[ProgressUpdate] = [call.args[1] for call in recorded.call_args_list]
    steps = list(dict.fromkeys(update.step for update in updates))
    assert steps == [INGESTION_STEP_CHUNKING, INGESTION_STEP_EMBEDDING, INGESTION_STEP_LINKING]
    final_embedding = [update for update in updates if update.step == INGESTION_STEP_EMBEDDING][-1]
    assert final_embedding.done == final_embedding.total > 0
    assert all(index["progress"] is None for index in indexes)

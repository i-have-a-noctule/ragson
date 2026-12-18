import asyncio
import time
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from ragson_sdk.ingestion.schemas import IngestionRequest
from ragson_sdk.testing.language_models import ScriptedLanguageModel
from ragson_server.application.entity_graphs.registry import (
    RESERVATION_LIFETIME,
    EntityGraphBuild,
    EntityGraphRegistry,
)
from ragson_server.application.entity_graphs.schemas import IndexLocation
from ragson_server.application.entity_graphs.service import EntityGraphs
from ragson_server.application.infrastructure.app_data import copy_app_data
from ragson_server.composition import (
    get_graph_store,
)
from tests.conftest import (
    DEMO_KNOWLEDGE_BASE_ID,
    TestHarness,
    build_harness,
    connected_app_database,
    run_to_completion,
    write_demo_bundle,
)
from tests.test_api_e2e import (
    contender,
    demo_experiment_request,
    make_client,
    write_demo_testset,
)

INDEXES_PATH = f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes"
GRAPH_PATH = f"{INDEXES_PATH}/default/entity-graph"
RECURSIVE_CHUNKING = {"chunker": "recursive", "chunk_size": 120, "chunk_overlap": 20}
POLL_INTERVAL_SECONDS = 0.02
MAXIMUM_POLLS = 250


@dataclass
class Api:
    client: TestClient
    harness: TestHarness

    def graph(self, path: str = GRAPH_PATH) -> dict[str, object]:
        response = self.client.get(path)
        assert response.status_code == 200, response.text
        return response.json()

    def settled_graph(self, path: str = GRAPH_PATH) -> dict[str, object]:
        for _ in range(MAXIMUM_POLLS):
            graph = self.graph(path)
            if graph["status"] != "building":
                return graph
            time.sleep(POLL_INTERVAL_SECONDS)
        raise AssertionError("the entity graph build never settled")

    def batch(self, size: int = 25, path: str = GRAPH_PATH) -> dict[str, object]:
        response = self.client.post(f"{path}/batches", json={"size": size})
        assert response.status_code == 200, response.text
        return response.json()

    def save(self, batch: dict[str, object], path: str = GRAPH_PATH) -> dict[str, object]:
        chunks = batch["chunks"]
        assert isinstance(chunks, list)
        response = self.client.post(
            f"{path}/extractions",
            json={
                "batch_id": batch["batch_id"],
                "extractions": [
                    {
                        "chunk_key": chunk["chunk_key"],
                        "entities": [chunk["title"]],
                        "facts": [[chunk["title"], "belongs to", "the demo"]],
                    }
                    for chunk in chunks
                ],
            },
        )
        assert response.status_code == 200, response.text
        return response.json()

    def extract_everything(self, path: str = GRAPH_PATH) -> None:
        while (batch := self.batch(path=path))["batch_id"] is not None:
            self.save(batch, path)

    def build(self, extractor: str, path: str = GRAPH_PATH) -> dict[str, object]:
        response = self.client.post(path, json={"extractor": extractor})
        assert response.status_code == 202, response.text
        return self.settled_graph(path)

    def index_status(self, index_id: str = "default") -> str | None:
        (index,) = [
            index
            for index in self.client.get(INDEXES_PATH).json()
            if index["index_id"] == index_id and index["status"] == "ready"
        ]
        return index["entity_graph"]["status"]


@pytest.fixture
def api(tmp_path: Path) -> Iterator[Api]:
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    run_to_completion(
        harness.pipeline().ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID))
    )
    client, _ = make_client(tmp_path, harness)
    with client:
        yield Api(client=client, harness=harness)


def test_an_agent_extracts_every_chunk_and_builds_the_graph(api: Api) -> None:
    assert api.index_status() == "not_built"
    before = api.graph()
    assert before["model_calls"] == 2 * int(str(before["chunks_total"]))

    first = api.batch(size=1)
    receipt = api.save(first)

    assert receipt["saved"] == 1
    assert receipt["remaining"] == int(str(before["chunks_total"])) - 1
    assert api.graph()["status"] == "extracting"
    assert api.index_status() == "extracting"
    assert api.client.post(GRAPH_PATH, json={"extractor": "agent"}).status_code == 409

    api.extract_everything()
    built = api.build("agent")

    assert built["status"] == "ready"
    assert built["model_calls"] == 0
    assert built["extractors"] == ["agent"]
    assert int(str(built["facts"])) > 0
    assert api.harness.language_model.requests == []
    assert api.index_status() == "ready"


def test_a_build_that_ends_while_its_record_is_read_still_reads_as_building(
    api: Api, monkeypatch: pytest.MonkeyPatch
) -> None:
    api.save(api.batch(size=1))
    build = EntityGraphBuild(graph_id="graph", knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID)
    monkeypatch.setattr(EntityGraphRegistry, "build_of", lambda _registry, _graph_id: build)
    read_record = EntityGraphs._record_of

    async def read_while_the_build_ends(graphs: EntityGraphs, index: IndexLocation):
        stale_record = await read_record(graphs, index)
        build.is_running = False
        return stale_record

    monkeypatch.setattr(EntityGraphs, "_record_of", read_while_the_build_ends)

    assert api.graph()["status"] == "building"


def test_a_model_pays_only_for_the_chunks_that_the_agent_left(api: Api) -> None:
    total = int(str(api.graph()["chunks_total"]))
    api.save(api.batch(size=1))

    built = api.build("model")

    assert built["status"] == "ready"
    assert built["extractors"] == ["agent", api.harness.language_model.model_name]
    assert len(api.harness.language_model.requests) == 2 * (total - 1)


def test_two_agents_never_get_the_same_chunk_and_a_lost_agent_frees_its_chunks() -> None:
    now = datetime(2026, 12, 15, tzinfo=UTC)
    moments = [now]
    registry = EntityGraphRegistry(clock=lambda: moments[-1])

    batch_id = registry.reserve("graph", ["a", "b"])
    assert registry.reserved_keys("graph") == {"a", "b"}

    moments.append(now + RESERVATION_LIFETIME - timedelta(seconds=1))
    assert registry.reserved_keys("graph") == {"a", "b"}
    moments.append(now + RESERVATION_LIFETIME)
    assert registry.reserved_keys("graph") == frozenset()

    registry.release("graph", batch_id)


def test_no_build_starts_while_an_index_changes_and_a_running_build_is_never_forgotten() -> None:
    registry = EntityGraphRegistry()
    with registry.index_change("kb"):
        assert registry.is_index_changing("kb")
        assert not registry.is_index_changing("other")
    assert not registry.is_index_changing("kb")

    async def running_build_survives_forget() -> bool:
        release = asyncio.Event()

        async def work() -> None:
            await release.wait()

        registry.track(EntityGraphBuild(graph_id="g", knowledge_base_id="kb"), work())
        registry.forget("g")
        is_still_building = registry.is_building_any("kb")
        release.set()
        await registry.wait_for_running(1)
        return is_still_building

    assert run_to_completion(running_build_survives_forget())


def test_a_refused_build_leaves_no_record(api: Api) -> None:
    registry = api.client.app.state.entity_graphs  # pyright: ignore
    with registry.index_change(DEMO_KNOWLEDGE_BASE_ID):
        refused = api.client.post(GRAPH_PATH, json={"extractor": "model"})

    assert refused.status_code == 409
    assert "is changing" in refused.json()["detail"]
    assert api.index_status() == "not_built"


def test_a_second_batch_skips_the_reserved_chunks(api: Api) -> None:
    first, second = api.batch(size=1), api.batch(size=1)

    assert first["chunks"] != second["chunks"]
    assert second["reserved_elsewhere"] == 1
    assert second["remaining"] == first["remaining"]


def test_a_batch_saved_twice_leaves_one_extraction_for_each_chunk(api: Api) -> None:
    batch = api.batch(size=2)

    api.save(batch)
    receipt = api.save(batch)

    assert receipt["saved"] == 2
    assert api.graph()["chunks_extracted"] == 2


def test_a_chunk_that_is_not_in_the_index_is_rejected_by_name(api: Api) -> None:
    response = api.client.post(
        f"{GRAPH_PATH}/extractions",
        json={"batch_id": "lost", "extractions": [{"chunk_key": "unknown"}]},
    )

    assert response.json()["saved"] == 0
    assert [rejected["chunk_key"] for rejected in response.json()["rejected"]] == ["unknown"]


def test_a_changed_index_makes_the_graph_out_of_date_without_a_model_call(
    api: Api, tmp_path: Path
) -> None:
    api.extract_everything()
    api.build("agent")
    document = next((tmp_path / DEMO_KNOWLEDGE_BASE_ID).rglob("hybrid.md"))
    document.write_text(document.read_text() + "\n\n## New section\n\nOne more paragraph.\n")
    run_to_completion(
        api.harness.pipeline().ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID))
    )

    graph = api.graph()

    assert graph["status"] == "out_of_date"
    assert 0 < int(str(graph["model_calls"])) < 2 * int(str(graph["chunks_total"]))
    assert api.harness.language_model.requests == []


def test_a_build_without_a_graph_store_names_the_storage_screen(api: Api) -> None:
    app = api.client.app
    assert isinstance(app, FastAPI)
    app.dependency_overrides[get_graph_store] = lambda: None

    response = api.client.post(GRAPH_PATH, json={"extractor": "agent"})

    assert response.status_code == 409
    assert "Storage" in response.json()["detail"]


def test_a_failed_build_says_why_and_the_next_one_can_start(api: Api) -> None:
    api.harness.entity_extraction_model = ScriptedLanguageModel(["not json"] * 200)

    failed = api.build("model")

    assert failed["status"] == "failed"
    assert "no chunk" in str(failed["error"])
    api.extract_everything()
    assert api.build("agent")["status"] == "ready"


def test_delete_removes_the_graph_and_keeps_the_facts(api: Api) -> None:
    api.extract_everything()
    api.build("agent")

    assert api.client.delete(GRAPH_PATH).status_code == 204

    graph = api.graph()
    assert graph["status"] == "not_built"
    assert graph["model_calls"] == 0
    assert api.harness.graph_store.entity_graphs == {}
    assert not [name for name in api.harness.vector_store.collections if name.startswith("entity")]


def test_the_graph_follows_make_default_and_goes_with_its_index(api: Api) -> None:
    response = api.client.post(INDEXES_PATH, json={"chunking": RECURSIVE_CHUNKING})
    assert response.status_code == 202, response.text
    index_id = response.json()["index_id"]
    for _ in range(MAXIMUM_POLLS):
        indexes = {index["index_id"]: index for index in api.client.get(INDEXES_PATH).json()}
        if indexes[index_id]["status"] == "ready":
            break
        time.sleep(POLL_INTERVAL_SECONDS)
    path = f"{INDEXES_PATH}/{index_id}/entity-graph"
    api.extract_everything(path)
    api.build("agent", path)
    assert api.index_status() == "not_built"

    assert api.client.post(f"{INDEXES_PATH}/{index_id}/default").status_code == 204

    assert api.index_status() == "ready"
    (demoted,) = [
        index["index_id"]
        for index in api.client.get(INDEXES_PATH).json()
        if index["index_id"] != "default"
    ]
    assert api.index_status(demoted) == "not_built"
    assert len(api.harness.graph_store.entity_graphs) == 1


def test_an_unknown_index_is_404(api: Api) -> None:
    assert api.client.get(f"{INDEXES_PATH}/missing/entity-graph").status_code == 404


def test_the_boot_prunes_a_graph_whose_index_is_gone(api: Api) -> None:
    api.extract_everything()
    api.build("agent")
    harness = api.harness
    entity_graphs: EntityGraphs = harness.entity_graphs()
    targets = [harness.vector_store_target]

    assert run_to_completion(entity_graphs.prune([DEMO_KNOWLEDGE_BASE_ID], targets)) == []
    (graph_id,) = harness.graph_store.entity_graphs
    assert run_to_completion(entity_graphs.prune([], targets)) == [graph_id]
    assert harness.graph_store.entity_graphs == {}


def test_a_database_switch_copies_the_facts_and_the_graph_records(api: Api, tmp_path: Path) -> None:
    api.extract_everything()
    api.build("agent")
    target = connected_app_database(tmp_path / "target.sqlite3")

    counts = run_to_completion(copy_app_data(api.harness.app_database, target))

    assert counts.entity_graphs_copied == 1
    assert counts.entity_extractions_copied == api.graph()["chunks_total"]
    (record,) = run_to_completion(target.entity_graphs.list_graphs())
    reference = IndexLocation.in_target(
        api.harness.vector_store_target,
        knowledge_base_id=record.knowledge_base_id,
        index_id=record.index_id,
        embedding_model=record.embedding_model,
    )
    assert record.graph_id == reference.names.graph_id


def test_a_contender_without_a_current_graph_is_refused_by_name(api: Api, tmp_path: Path) -> None:
    write_demo_testset(tmp_path / "testsets")
    request = demo_experiment_request(contenders=[contender("simple"), contender("entity_graph")])
    question = {
        "query": "hybrid search",
        "strategy": "entity_graph",
        "knowledge_base_ids": [DEMO_KNOWLEDGE_BASE_ID],
    }

    refused = api.client.post("/experiments", json=request)

    assert refused.status_code == 409
    assert "Entity graph · default can not run" in refused.json()["detail"]
    assert "Indexes tab" in refused.json()["detail"]
    assert api.client.post("/rag/execute", json=question).status_code == 409

    api.extract_everything()
    api.build("agent")
    answered = api.client.post("/rag/execute", json=question)

    assert answered.status_code == 200, answered.text
    result = answered.json()
    steps = [step["step"] for step in result["trace"]]
    assert steps[:3] == [
        "entity_graph.link_facts",
        "entity_graph.filter_facts",
        "entity_graph.rank",
    ]
    linked, filtered = [stage for stage in result["audit"] if stage["kind"] == "facts"]
    assert all(fact["kept"] for fact in linked["facts"])
    assert sum(fact["kept"] for fact in filtered["facts"]) == 1
    assert filtered["usage"]["calls"] == 1
    assert {"fact_search", "fact_filter", "graph_ranking"} <= set(result["latency_breakdown"])
    assert "retrieval.fact_filter" in result["prompt_versions"]

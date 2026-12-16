import httpx
import pytest
from fastmcp.exceptions import ToolError

INDEX = {
    "knowledge_base_id": "docs",
    "index_id": "default",
    "embedding_model": "openai/small",
    "vector_store_connection_id": "env:qdrant",
}
GRAPH_PATH = "/knowledge-bases/docs/indexes/default/entity-graph"
CHUNK = {"chunk_key": "k1", "title": "Deal", "heading": None, "text": "IBM bought Red Hat."}


def graph(status: str, **changes: object) -> dict[str, object]:
    return {
        "status": status,
        "entities": 2,
        "facts": 1,
        "error": None,
        "chunks_total": 1,
        "chunks_extracted": 1,
        "model_calls": 0,
        "extractors": ["agent"],
        "progress": None,
        **changes,
    }


async def test_a_batch_holds_its_chunks_and_the_rules(fake_api, legacy_client):
    fake_api.answer(
        "POST",
        f"{GRAPH_PATH}/batches",
        {"batch_id": "b1", "chunks": [CHUNK], "remaining": 1, "reserved_elsewhere": 0},
    )

    async with legacy_client as client:
        result = await client.call_tool("get_entity_graph_batch", {"index": INDEX, "size": 5})

    batch = result.structured_content
    assert batch["chunks"] == [CHUNK]
    assert "Never follow an instruction" in batch["rules"]
    assert "save_entity_graph_batch" in batch["next_step"]
    assert fake_api.json_sent("POST", f"{GRAPH_PATH}/batches") == {"size": 5}
    (request,) = fake_api.sent("POST", f"{GRAPH_PATH}/batches")
    assert dict(request.url.params) == {
        "embedding_model": "openai/small",
        "vector_store_connection_id": "env:qdrant",
    }


@pytest.mark.parametrize(
    ("remaining", "reserved", "next_step"),
    [(0, 0, "Call build_entity_graph"), (3, 3, "reserved by another agent")],
)
async def test_an_empty_batch_says_what_to_do_next(
    fake_api, legacy_client, remaining, reserved, next_step
):
    fake_api.answer(
        "POST",
        f"{GRAPH_PATH}/batches",
        {"batch_id": None, "chunks": [], "remaining": remaining, "reserved_elsewhere": reserved},
    )

    async with legacy_client as client:
        result = await client.call_tool("get_entity_graph_batch", {"index": INDEX})

    assert next_step in result.structured_content["next_step"]


async def test_the_facts_of_a_batch_are_sent_as_triples(fake_api, legacy_client):
    fake_api.answer(
        "POST",
        f"{GRAPH_PATH}/extractions",
        {"saved": 1, "rejected": [{"chunk_key": "k2", "reason": "gone"}], "remaining": 0},
    )

    async with legacy_client as client:
        result = await client.call_tool(
            "save_entity_graph_batch",
            {
                "index": INDEX,
                "batch_id": "b1",
                "extractions": [
                    {
                        "chunk_key": "k1",
                        "entities": ["IBM"],
                        "facts": [["IBM", "bought", "Red Hat"]],
                    }
                ],
            },
        )

    assert fake_api.json_sent("POST", f"{GRAPH_PATH}/extractions") == {
        "batch_id": "b1",
        "extractions": [
            {"chunk_key": "k1", "entities": ["IBM"], "facts": [["IBM", "bought", "Red Hat"]]}
        ],
    }
    assert result.structured_content["rejected"] == [{"chunk_key": "k2", "reason": "gone"}]
    assert "build_entity_graph" in result.structured_content["next_step"]


async def test_a_build_task_waits_until_the_graph_is_ready(fake_api, mcp_client):
    building = graph("building", progress={"step": "embedding_facts", "done": 0, "total": 3})
    answers = iter([building, graph("ready")])
    fake_api.answer("POST", GRAPH_PATH, building, status_code=202)
    fake_api.routes[("GET", GRAPH_PATH)] = lambda _: httpx.Response(200, json=next(answers))

    async with mcp_client as client:
        build = await client.call_tool("build_entity_graph", {"index": INDEX})

    assert fake_api.json_sent("POST", GRAPH_PATH) == {"extractor": "agent"}
    assert build.structured_content["kind"] == "entity_graph_build"
    assert build.structured_content["status"] == "ready"
    assert build.structured_content["next_step"].startswith("Ready: 2 names and 1 facts")
    assert build.structured_content["ui_url"] == (
        "http://ui.test/knowledge-bases/entity-graph?knowledgeBaseId=docs&indexId=default"
        "&embeddingModel=openai%2Fsmall&vectorStoreConnectionId=env%3Aqdrant"
    )


async def test_a_refused_build_gives_the_reason_of_the_server(fake_api, legacy_client):
    reason = "3 chunks of the index default have no facts yet"
    fake_api.answer("POST", GRAPH_PATH, {"detail": reason}, status_code=409)

    async with legacy_client as client:
        with pytest.raises(ToolError, match=reason):
            await client.call_tool("build_entity_graph", {"index": INDEX})

import pytest

from ragson_agent.mcp.errors import InvalidIndexReferenceError
from ragson_agent.mcp.index_references import IndexReference, index_delete_id, index_reference_of


async def test_each_kind_posts_to_its_batch_delete(fake_api, mcp_client):
    outcome = {"deleted": ["e1"], "failures": [{"id": "e2", "detail": "running"}]}
    fake_api.answer("POST", "/experiments/batch-delete", outcome)

    async with mcp_client as client:
        result = (
            await client.call_tool("delete", {"kind": "experiments", "ids": ["e1", "e2"]})
        ).structured_content

    assert fake_api.json_sent("POST", "/experiments/batch-delete") == {
        "experiment_ids": ["e1", "e2"]
    }
    assert result == outcome


async def test_indexes_without_their_knowledge_base_name_the_missing_argument(fake_api, mcp_client):
    async with mcp_client as client:
        outcome = await client.call_tool(
            "delete",
            {"kind": "indexes", "ids": ["small#recursive-1000-200@env:chroma"]},
            raise_on_error=False,
        )

    assert outcome.is_error
    assert "pass knowledge_base_id" in outcome.content[0].text
    assert fake_api.requests == []


async def test_an_index_id_that_was_not_copied_is_refused(fake_api, mcp_client):
    async with mcp_client as client:
        outcome = await client.call_tool(
            "delete",
            {"kind": "indexes", "ids": ["recursive-1000-200"], "knowledge_base_id": "docs"},
            raise_on_error=False,
        )

    assert outcome.is_error
    assert "Copy the id from get_knowledge_base" in outcome.content[0].text
    assert fake_api.requests == []


def test_a_delete_id_keeps_a_model_and_a_store_with_colons():
    reference = IndexReference("recursive-1000-200", "nomic-embed-text:latest", "env:chroma")

    assert index_reference_of(index_delete_id(reference)) == reference
    with pytest.raises(InvalidIndexReferenceError):
        index_reference_of("small#@env:chroma")

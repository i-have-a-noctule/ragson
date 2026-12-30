"""A test set that leaves Ragson as a file and comes back.

Catches:
- an import that loses the expected sources, so every source metric is empty
- an import that changes a question, an answer or a category
"""

from collections.abc import Callable

from ragson_testkit.server import JsonObject, RunningServer

CASE: JsonObject = {
    "question": "How long does a refund take?",
    "expected_answer": "Five days.",
    "category": "Refunds",
    "expected_source_paths": ["refunds.md.md"],
}


def test_an_exported_testset_comes_back_with_every_field(
    running_server: RunningServer, unique_name: Callable[[str], str]
):
    knowledge_base_id = unique_name("refunds")
    running_server.publish_documents(knowledge_base_id, {"refunds.md": "Refunds take five days."})
    testset_id = running_server.create_testset(knowledge_base_id, [CASE])
    exported = running_server.client.get(f"/testsets/{testset_id}/export").json()

    imported = running_server.client.post("/testsets/import", json=exported).json()

    assert imported["testset_id"] != testset_id
    [case] = imported["cases"]
    assert {name: case[name] for name in CASE} == CASE

"""A test set that leaves Ragson as a file and comes back.

Catches:
- an import that loses the expected sources, so every source metric is empty
- an import that changes a question, an answer, a category or a source page
- a CSV file without a source page column that no longer imports
- a page that stays on a case after its source became another file
"""

from collections.abc import Callable

from ragson_testkit.server import JsonObject, RunningServer

CASE: JsonObject = {
    "question": "How long does a refund take?",
    "expected_answer": "Five days.",
    "category": "Refunds",
    "expected_source_paths": ["refunds.md.md"],
    "source_page": 4,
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


def test_a_csv_file_imports_with_and_without_a_source_page(
    running_server: RunningServer, unique_name: Callable[[str], str]
):
    knowledge_base_id = unique_name("refunds")
    running_server.publish_documents(knowledge_base_id, {"refunds.md": "Refunds take five days."})

    with_page = import_csv(
        running_server, knowledge_base_id, "question,expected_answer,source_page\nWhen?,Now.,4\n"
    )
    without_page = import_csv(
        running_server, knowledge_base_id, "question,expected_answer\nWhen?,Now.\n"
    )

    assert [case["source_page"] for case in (*with_page, *without_page)] == [4, None]


def test_a_new_source_clears_the_page_of_the_old_one(
    running_server: RunningServer, unique_name: Callable[[str], str]
):
    knowledge_base_id = unique_name("refunds")
    running_server.publish_documents(knowledge_base_id, {"refunds.md": "Refunds take five days."})
    testset_id = running_server.create_testset(knowledge_base_id, [CASE])
    [case] = running_server.client.get(f"/testsets/{testset_id}").json()["cases"]
    case_path = f"/testsets/{testset_id}/cases/{case['case_id']}"

    same_source = running_server.client.patch(case_path, json={"question": "How long?"})
    new_source = running_server.client.patch(
        case_path, json={"expected_source_paths": ["shipping.md.md"]}
    )

    assert (same_source.json()["source_page"], new_source.json()["source_page"]) == (4, None)


def import_csv(
    running_server: RunningServer, knowledge_base_id: str, text: str
) -> list[JsonObject]:
    response = running_server.client.post(
        "/testsets/import-file",
        data={"knowledge_base_id": knowledge_base_id, "name": "Imported"},
        files={"file": ("cases.csv", text.encode(), "text/csv")},
    )
    return response.json()["cases"]

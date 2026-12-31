"""Just grep reads the files of a knowledge base, so it needs no index.

Catches:
- a knowledge base with no index that Just grep refuses
- a file with no parsed text that disappears from the search with no message
- a file of an imported bundle that no converter reads, which blocks Just grep for ever
- a spreadsheet that the agent can not query, because its index stores no table profiles
- a strategy that needs an index and runs without one
"""

import json
import shutil
from collections.abc import Callable

import pytest

from ragson_server.application.jobs.schemas import Experiment
from ragson_testkit.server import JsonObject, RunningServer
from ragson_testkit.wiremock import Lane

FILES = {"refunds.md": "A refund takes five days.", "shipping.md": "The shipping cost is flat."}
QUESTION: JsonObject = {
    "question": "How long does a refund take?",
    "expected_answer": "Five days.",
    "expected_source_paths": ["refunds.md.md"],
}


@pytest.fixture
def unindexed(running_server: RunningServer, unique_name: Callable[[str], str]) -> str:
    knowledge_base_id = unique_name("unindexed")
    running_server.publish_documents(knowledge_base_id, FILES)
    return knowledge_base_id


def test_a_question_and_an_experiment_run_without_an_index(
    running_server: RunningServer, unindexed: str
):
    answer = running_server.ask(unindexed, strategy="just_grep").json()
    experiment = running_server.run_experiment(
        knowledge_base=unindexed,
        testset=running_server.create_testset(unindexed, [QUESTION]),
        contenders={"grep": "careful"},
        contender_options={"grep": {"strategy": "just_grep", "index_id": "an-index-of-before"}},
    )

    assert answer["chunks"][0]["concept_path"] == "refunds.md.md"
    finished = Experiment.model_validate(experiment)
    [run] = finished.cases[0].runs
    assert (run.status, run.error) == ("done", None)
    assert finished.contenders[0].index_id == "default"


def test_an_experiment_still_refuses_a_contender_whose_index_is_missing(
    running_server: RunningServer, unindexed: str
):
    response = running_server.client.post(
        "/experiments",
        json={
            "name": "One contender needs an index",
            "knowledge_base_id": unindexed,
            "testset_id": running_server.create_testset(unindexed, [QUESTION]),
            "contenders": [
                {"contender_id": "grep", "strategy": "just_grep"},
                {"contender_id": "vectors", "strategy": "simple"},
            ],
        },
    )

    assert response.status_code == 409
    assert "not ingested" in response.json()["detail"]


def test_a_file_with_no_parsed_text_stops_the_question(
    running_server: RunningServer, unindexed: str
):
    shutil.rmtree(running_server.data_directory / "knowledge_bases" / unindexed / ".parsed")

    response = running_server.ask(unindexed, strategy="just_grep")

    assert response.status_code == 409
    assert response.json()["detail"] == (
        f"2 files have no parsed text in the knowledge base {unindexed}. "
        "Build an index: the build parses the files"
    )


def test_a_file_that_no_converter_reads_does_not_stop_the_question(
    running_server: RunningServer, unindexed: str
):
    bundle = running_server.data_directory / "knowledge_bases" / unindexed
    (bundle / "data.json").write_text("{}", encoding="utf-8")
    (bundle / "data.md").write_text(
        "---\ntype: note\ntitle: Data\nresource: data.json\n---\nThe raw data.", encoding="utf-8"
    )

    assert running_server.ask(unindexed, strategy="just_grep").status_code == 200


def test_an_unknown_knowledge_base_is_not_found(running_server: RunningServer):
    assert running_server.ask("no-such-base", strategy="just_grep").status_code == 404


def test_the_agent_gets_the_tables_of_a_spreadsheet_whatever_the_index_holds(
    running_server: RunningServer, running_lane: Lane, unique_name: Callable[[str], str]
):
    knowledge_base_id = unique_name("tables")
    running_server.publish_documents(
        knowledge_base_id, {**FILES, "sales.csv": "region,amount\nnorth,10\nsouth,20\n"}
    )
    running_server.build_index(knowledge_base_id)
    requests_before = len(running_lane.requests_to("chat/completions"))

    running_server.ask(knowledge_base_id, strategy="just_grep")

    first_turn = json.loads(running_lane.requests_to("chat/completions")[requests_before].body)
    descriptions = {
        tool["function"]["name"]: tool["function"]["description"] for tool in first_turn["tools"]
    }
    assert list(descriptions) == [
        "grep",
        "glob",
        "read_file",
        "follow_links",
        "read_document",
        "query_table",
    ]
    assert descriptions["query_table"].endswith("Tables: sales_csv_ff0ebb.")

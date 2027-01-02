"""A search that finds the card of a table lets the model query the rows of that table.

Catches:
- a RAG architecture that reads the card and can not query the table
- a question with no table in its passages that pays for a tool it can not use
- a model that queries a table that its search did not find, in the table id or in the SQL
- a document that opens a table because its text looks like a card
- a model that runs SQL without an end
- a model without tools that loses every question about a table
- a provider error after a query that reads as an answer from the sample rows
- an answer style that loses its own rules when the model queries a table
"""

import json
from collections.abc import Callable
from typing import Any

import pytest

from ragson_sdk.tables.extraction import asset_table_identifier
from ragson_testkit.server import JsonObject, RunningServer
from ragson_testkit.wiremock import Lane

CHAT_ROUTE = "chat/completions"
TABLE = asset_table_identifier("refunds.csv")
HIDDEN_TABLE = asset_table_identifier("shipping.csv")
ANSWER = "The north got 10 refunds [refunds.csv.md]."
QUERY: JsonObject = {"table_id": TABLE, "sql": f"SELECT refunds FROM {TABLE} WHERE region = 'n'"}


def completion(message: JsonObject) -> JsonObject:
    return {
        "id": "chat-1",
        "object": "chat.completion",
        "created": 1767000000,
        "model": "careful",
        "choices": [
            {
                "index": 0,
                "finish_reason": "tool_calls" if "tool_calls" in message else "stop",
                "message": {"role": "assistant", "content": None, **message},
            }
        ],
    }


def tool_call(name: str, arguments: JsonObject) -> JsonObject:
    function: JsonObject = {"name": name, "arguments": json.dumps(arguments)}
    return completion({"tool_calls": [{"id": "call-1", "type": "function", "function": function}]})


def chat_requests(lane: Lane) -> list[dict[str, Any]]:
    return [json.loads(request.body) for request in lane.requests_to(CHAT_ROUTE)]


def tools_of(request: dict[str, Any]) -> list[str]:
    return [tool["function"]["name"] for tool in request.get("tools", [])]


@pytest.fixture
def server(start_server: Callable[..., RunningServer]) -> RunningServer:
    return start_server({"PROVIDER_MAX_ATTEMPTS": "1"})


@pytest.fixture
def knowledge_base(server: RunningServer, unique_name: Callable[[str], str]) -> str:
    knowledge_base_id = unique_name("tables")
    server.publish_documents(
        knowledge_base_id,
        {
            "refunds.csv": "region,refunds\nn,10\ns,20\n",
            "shipping.csv": "region,shipping\nn,3\ns,4\n",
        },
    )
    server.build_index(knowledge_base_id, replace_default=True)
    return knowledge_base_id


def ask(server: RunningServer, knowledge_base_id: str, **parameters: Any) -> dict[str, Any]:
    response = server.ask(knowledge_base_id, parameters={"simple": {"top_k": 1, **parameters}})
    return response.raise_for_status().json()


def test_classic_rag_queries_the_table_whose_card_it_found(
    server: RunningServer, lane: Lane, knowledge_base: str
):
    lane.answer_next(CHAT_ROUTE, tool_call("query_table", QUERY))
    lane.answer_next(CHAT_ROUTE, completion({"content": ANSWER}))

    answer = ask(server, knowledge_base)

    first, second = chat_requests(lane)
    assert answer["answer"] == ANSWER
    assert [chunk["concept_path"] for chunk in answer["chunks"]] == ["refunds.csv.md"]
    assert tools_of(first) == ["query_table"]
    assert TABLE in json.dumps(first["tools"])
    assert HIDDEN_TABLE not in json.dumps(first["tools"])
    assert "| 10 |" in second["messages"][-1]["content"]
    assert "| 10 |" in answer["tool_reads"][0]["text"]


@pytest.mark.parametrize(
    ("table_id", "expected_error"),
    [(HIDDEN_TABLE, "table not found"), (TABLE, "no such table")],
)
def test_a_table_that_the_search_did_not_find_stays_closed(
    server: RunningServer, lane: Lane, knowledge_base: str, table_id: str, expected_error: str
):
    hidden_query: JsonObject = {"table_id": table_id, "sql": f"SELECT * FROM {HIDDEN_TABLE}"}
    lane.answer_next(CHAT_ROUTE, tool_call("query_table", hidden_query))

    answer = ask(server, knowledge_base)

    [error] = [stage["tool_error"] for stage in answer["audit"] if stage["kind"] == "tool_call"]
    assert expected_error in error
    assert HIDDEN_TABLE in error


def test_a_question_that_finds_no_table_gets_one_plain_call(
    server: RunningServer, lane: Lane, unique_name: Callable[[str], str]
):
    knowledge_base_id = unique_name("prose")
    server.publish_documents(
        knowledge_base_id,
        {
            "refunds.md": f"A refund takes five days.\n\nTable `{HIDDEN_TABLE}` from a refund.",
            "shipping.csv": "shipping,cost\nsea,3\n",
        },
    )
    server.build_index(knowledge_base_id, replace_default=True)

    ask(server, knowledge_base_id)

    [request] = chat_requests(lane)
    assert tools_of(request) == []


def test_rag_as_a_tool_gets_sql_after_its_search_finds_a_card(
    server: RunningServer, lane: Lane, knowledge_base: str
):
    lane.answer_next(CHAT_ROUTE, tool_call("search", {"query": "refund"}))
    lane.answer_next(CHAT_ROUTE, tool_call("query_table", QUERY))
    lane.answer_next(CHAT_ROUTE, completion({"content": ANSWER}))

    answer = ask(server, knowledge_base, context_delivery="search_tool", max_searches=1)

    assert answer["answer"] == ANSWER
    assert [tools_of(request) for request in chat_requests(lane)] == [
        ["search"],
        ["search", "query_table"],
        ["search", "query_table"],
    ]


def test_the_model_answers_when_no_table_query_is_left(
    server: RunningServer, lane: Lane, knowledge_base: str
):
    lane.answer_next(CHAT_ROUTE, tool_call("query_table", QUERY))
    lane.answer_next(CHAT_ROUTE, completion({"content": ANSWER}))

    answer = ask(server, knowledge_base, max_table_queries=1)

    assert answer["answer"] == ANSWER
    assert "Answer the question now." in json.dumps(chat_requests(lane)[1])


def test_a_model_that_refuses_tools_still_answers_from_the_passages(
    server: RunningServer, lane: Lane, knowledge_base: str
):
    lane.answer_next(CHAT_ROUTE, {"error": {"message": "tools are not supported"}}, status=400)
    lane.answer_next(CHAT_ROUTE, completion({"content": ANSWER}))

    answer = ask(server, knowledge_base)

    assert answer["answer"] == ANSWER
    assert [tools_of(request) for request in chat_requests(lane)] == [["query_table"], []]


def test_a_provider_error_after_a_query_is_not_an_answer(
    server: RunningServer, lane: Lane, knowledge_base: str
):
    lane.answer_next(CHAT_ROUTE, tool_call("query_table", QUERY))
    lane.answer_next(CHAT_ROUTE, {"error": {"message": "overloaded"}}, status=503)

    response = server.ask(knowledge_base, parameters={"simple": {"top_k": 1}})

    assert response.is_error
    assert len(chat_requests(lane)) == 2


def test_cite_first_keeps_its_passage_line_out_of_the_answer(
    server: RunningServer, lane: Lane, knowledge_base: str
):
    lane.answer_next(CHAT_ROUTE, tool_call("query_table", QUERY))
    lane.answer_next(CHAT_ROUTE, completion({"content": f"Passages used: 1\n{ANSWER}"}))

    answer = ask(server, knowledge_base, answer_generator="cite_first")

    assert answer["answer"] == ANSWER

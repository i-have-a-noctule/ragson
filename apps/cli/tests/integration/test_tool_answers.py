"""What an agent reads back from a tool.

Catches:
- a new tool that nobody tested
- an error that gives the agent no next step, or that shows a traceback
- a link that opens no screen of the console
- a delete that hides which records stayed, and why
- a file outside the inbox that an agent can upload
"""

import re
from collections.abc import Callable, Iterable
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import pytest
from fastmcp.exceptions import ToolError

from ragson_testkit.server import JsonObject, RunningServer
from ragson_testkit.stack import REPOSITORY_ROOT

# A person must read the tests before a new tool joins this list.
COVERED_TOOLS = {
    "ask_question",
    "build_entity_graph",
    "build_index",
    "cancel_experiment",
    "create_experiment",
    "create_testset",
    "delete",
    "edit_testset",
    "get_entity_graph_batch",
    "get_experiment",
    "get_knowledge_base",
    "get_status",
    "get_testset",
    "preview_chunking",
    "rescore_experiment",
    "save_entity_graph_batch",
    "save_evaluator",
    "upload_documents",
}
CASES: list[JsonObject] = [
    {"question": "How long does a refund take?", "expected_answer": "Five days."}
]


def links_without_a_screen(links: Iterable[str]) -> list[str]:
    """The links whose path matches no route file of the console."""
    route_tree = (REPOSITORY_ROOT / "apps/console/src/routeTree.gen.ts").read_text()
    screens = [
        re.compile(re.sub(r"\\\$\w+", "[^/]+", re.escape(route.rstrip("/"))))
        for route in re.findall(r"^    \| '(/[^']+)'$", route_tree, re.MULTILINE)
    ]
    return [
        link
        for link in links
        if not any(screen.fullmatch(urlsplit(link).path) for screen in screens)
    ]


async def error_of(agent: Any, tool: str, **arguments: Any) -> str:
    with pytest.raises(ToolError) as raised:
        await agent.call(tool, **arguments)
    return str(raised.value)


async def test_every_listed_tool_has_a_test(agent: Any):
    listed = {tool.name for tool in await agent.client.list_tools()}

    assert listed == COVERED_TOOLS


@pytest.mark.parametrize(
    ("tool", "arguments", "next_step"),
    [
        (
            "get_knowledge_base",
            {"knowledge_base_id": "unknown"},
            "Call get_knowledge_base without an id to list them.",
        ),
        (
            "get_testset",
            {"testset_id": "unknown"},
            "List the records first to get a valid id.",
        ),
        (
            "get_experiment",
            {"experiment_id": "unknown"},
            "List the records first to get a valid id.",
        ),
        (
            "delete",
            {"kind": "indexes", "ids": ["wrong"], "knowledge_base_id": "unknown"},
            "Copy the id from get_knowledge_base.",
        ),
        (
            "upload_documents",
            {
                "knowledge_base_id": "refunds",
                "source": {"kind": "new", "inbox_paths": ["../secret.md"]},
            },
            "Call get_status for the inbox files you can use.",
        ),
    ],
)
async def test_an_error_tells_the_agent_what_to_do_next(
    agent: Any, tool: str, arguments: dict[str, Any], next_step: str
):
    error = await error_of(agent, tool, **arguments)

    assert next_step in error
    assert "Traceback" not in error


async def test_an_upload_can_not_leave_the_inbox_through_a_link(agent: Any, tmp_path: Path):
    outside = tmp_path.parent / f"{tmp_path.name}-secret.md"
    outside.write_text("The password is rosebud.")
    (tmp_path / "linked.md").symlink_to(outside)

    error = await error_of(
        agent,
        "upload_documents",
        knowledge_base_id="refunds",
        source={"kind": "new", "inbox_paths": ["linked.md"]},
    )

    assert "the link leaves the inbox" in error


async def test_every_link_opens_a_screen_of_the_console(
    agent: Any, unique_name: Callable[[str], str]
):
    knowledge_base_id = unique_name("refunds")
    await agent.publish(knowledge_base_id, {"refunds.md": "A refund takes five days."})
    await agent.build_index(knowledge_base_id)
    testset = await agent.call(
        "create_testset",
        name="Refund questions",
        knowledge_base_id=knowledge_base_id,
        source={"kind": "cases", "cases": CASES},
    )
    job = await agent.call(
        "create_experiment",
        experiment={
            "name": "One model",
            "knowledge_base_id": knowledge_base_id,
            "testset_id": testset["testset_id"],
            "contenders": [{"contender_id": "only", "strategy": "simple"}],
        },
    )
    result = await agent.finished("get_experiment", experiment_id=job["job_id"])
    page = await agent.call("get_experiment", experiment_id=job["job_id"], case_filter="all")
    audit = await agent.call(
        "get_experiment",
        experiment_id=job["job_id"],
        case_id=page["rows"][0]["case_id"],
        contender="only",
    )
    detail = await agent.call("get_knowledge_base", knowledge_base_id=knowledge_base_id)

    links = [
        detail["url"],
        detail["indexes_url"],
        testset["url"],
        job["ui_url"],
        result["tracking_url"],
        result["results_url"],
        page["questions_url"],
        audit["ui_url"],
    ]
    assert links_without_a_screen(links) == []
    assert links_without_a_screen(["http://ragson.test/no-such-screen"]) != []


async def test_a_delete_names_the_record_that_went_and_the_one_that_stayed(
    agent: Any, server: RunningServer, unique_name: Callable[[str], str]
):
    knowledge_base_id = unique_name("refunds")
    server.publish_documents(knowledge_base_id, {"refunds.md": "A refund takes five days."})
    testset_id = server.create_testset(knowledge_base_id, CASES)

    outcome = await agent.call("delete", kind="testsets", ids=[testset_id, "unknown"])

    assert outcome["deleted"] == [testset_id]
    assert [failure["id"] for failure in outcome["failures"]] == ["unknown"]
    assert "unknown" in outcome["failures"][0]["detail"]


async def test_a_stopped_ragson_tells_the_agent_how_to_start_it(
    agent_of: Callable[[RunningServer], Any], start_server: Callable[..., RunningServer]
):
    server = start_server({})
    server.stop()

    async with agent_of(server) as agent:
        status = await agent.call("get_status")
        error = await error_of(agent, "get_testset")

    assert (status["reachable"], "docker compose up -d" in status["next_steps"][0]) == (False, True)
    assert "docker compose up -d" in error
    assert "Traceback" not in error

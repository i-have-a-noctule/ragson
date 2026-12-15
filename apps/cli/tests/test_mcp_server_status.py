import httpx
import mcp.types as mt
from fastmcp import Client

from ragson_cli.mcp.annotations import CHANGES, CREATES, DESTRUCTIVE, READ_ONLY
from ragson_cli.mcp.client_activity import ClientActivity, client_info_of
from ragson_cli.mcp.server import build_server
from ragson_cli.mcp.status_route import effect_of, summary_of


def test_a_client_seen_twice_keeps_one_entry_with_the_latest_call():
    activity = ClientActivity()

    activity.record(client_name="cursor-vscode", client_version="1.0")
    first_seen_at = activity.clients()[0].first_seen_at
    activity.record(client_name="cursor-vscode", client_version="1.1")

    (client,) = activity.clients()
    assert client.first_seen_at == first_seen_at
    assert client.last_seen_at >= first_seen_at
    assert client.client_version == "1.1"


def test_a_tool_description_keeps_its_whole_first_paragraph():
    docstring = (
        "Status, progress and the verdict,\n    and the price of each run.\n\n    Call it again."
    )

    assert summary_of(docstring) == "Status, progress and the verdict, and the price of each run."
    assert summary_of(None) == ""


def test_each_tool_annotation_maps_to_one_effect():
    assert effect_of(READ_ONLY) == "read_only"
    assert effect_of(CREATES) == "creates"
    assert effect_of(CHANGES) == "changes"
    assert effect_of(DESTRUCTIVE) == "destructive"
    assert effect_of(None) == "destructive"


async def test_the_status_route_reports_the_tools_and_the_clients_that_called(
    fake_api, agent_settings
):
    server = build_server(agent_settings, transport=httpx.MockTransport(fake_api.handle))
    async with Client(server) as client:
        await client.list_tools()

    http = httpx.AsyncClient(
        transport=httpx.ASGITransport(app=server.http_app()), base_url="http://mcp.test"
    )
    async with http:
        report = (await http.get("/status")).json()

    tool_names = {tool["name"] for tool in report["tools"]}
    assert report["server_name"] == "ragson"
    assert report["mcp_url"] == "http://localhost:8765/mcp"
    assert {"get_status", "create_experiment"} <= tool_names
    assert [client["client_name"] for client in report["clients"]] == ["fastmcp"]


async def test_no_tool_takes_a_secret(mcp_client):
    async with mcp_client as client:
        tools = await client.list_tools()

    parameter_names = {
        parameter for tool in tools for parameter in tool.input_schema.get("properties", {})
    }
    assert not {"secrets", "api_key", "password", "token"} & parameter_names


async def test_models_and_stores_are_left_to_the_console(mcp_client):
    async with mcp_client as client:
        tool_names = {tool.name for tool in await client.list_tools()}

    assert len(tool_names) == 18
    assert not {name for name in tool_names if "provider" in name or "infrastructure" in name}


async def test_the_long_jobs_can_run_as_mcp_tasks(mcp_client, legacy_client):
    async with mcp_client as client:
        extensions = client.server_capabilities.extensions
    async with legacy_client as client:
        tools = await client.list_tools()

    assert "io.modelcontextprotocol/tasks" in extensions
    assert {tool.name for tool in tools if tool.execution} == {
        "build_index",
        "build_entity_graph",
        "create_testset",
        "create_experiment",
        "rescore_experiment",
    }


def test_a_client_without_a_handshake_is_read_from_the_request_meta():
    handshake = mt.InitializeRequestParams(
        protocol_version="2025-11-25",
        capabilities=mt.ClientCapabilities(),
        client_info=mt.Implementation(name="cursor-vscode", version="1.0"),
    )
    modern_meta = {mt.CLIENT_INFO_META_KEY: {"name": "claude-code", "version": "2.1"}}

    assert client_info_of(handshake, modern_meta) == handshake.client_info
    assert client_info_of(None, modern_meta) == mt.Implementation(name="claude-code", version="2.1")
    assert client_info_of(None, {mt.CLIENT_INFO_META_KEY: {"version": "2.1"}}) is None
    assert client_info_of(None, {"progressToken": 2}) is None
    assert client_info_of(None, None) is None


async def test_clients_on_both_revisions_are_recorded(fake_api, agent_settings):
    server = build_server(agent_settings, transport=httpx.MockTransport(fake_api.handle))
    for mode, client_name in (("auto", "claude-code"), ("legacy", "cursor-vscode")):
        client_info = mt.Implementation(name=client_name, version="1.0")
        async with Client(server, mode=mode, client_info=client_info) as client:
            await client.list_tools()

    http = httpx.AsyncClient(
        transport=httpx.ASGITransport(app=server.http_app()), base_url="http://mcp.test"
    )
    async with http:
        report = (await http.get("/status")).json()

    assert {client["client_name"] for client in report["clients"]} == {
        "claude-code",
        "cursor-vscode",
    }

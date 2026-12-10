from ragson_agent.mcp.connection_commands import cli_command_for

PROVIDER_TYPES = {
    "types": [
        {
            "provider_type": "openai",
            "display_name": "OpenAI",
            "credential_fields": [{"name": "api_key", "kind": "secret", "required": True}],
        },
        {
            "provider_type": "ollama",
            "display_name": "Ollama",
            "credential_fields": [{"name": "api_base", "kind": "url", "required": True}],
        },
    ],
    "secrets_storage_available": True,
}
CONNECTION = {
    "connection_id": "usr_1",
    "display_name": "Local",
    "status": {"state": "unverified"},
}


async def test_a_provider_with_a_secret_returns_the_command_for_the_user(fake_api, mcp_client):
    fake_api.answer("GET", "/providers/types", PROVIDER_TYPES)

    async with mcp_client as client:
        preparation = (
            await client.call_tool(
                "prepare_provider_connection",
                {
                    "provider_type": "openai",
                    "display_name": "OpenAI",
                    "capabilities": ["llm", "embedding"],
                },
            )
        ).structured_content

    assert preparation["outcome"] == "needs_the_user"
    assert preparation["command"] == (
        "uv run --project apps/agent-interface ragson --web-url http://ui.test providers add "
        "openai --name OpenAI --capability llm --capability embedding"
    )
    assert "api_key" in preparation["reason"]
    assert fake_api.sent("POST", "/providers/connections") == []


async def test_a_provider_without_a_secret_is_connected_at_once(fake_api, mcp_client):
    fake_api.answer("GET", "/providers/types", PROVIDER_TYPES)
    fake_api.answer("POST", "/providers/connections", CONNECTION, 201)

    async with mcp_client as client:
        preparation = (
            await client.call_tool(
                "prepare_provider_connection",
                {
                    "provider_type": "ollama",
                    "display_name": "Local",
                    "capabilities": ["llm"],
                    "settings": {"api_base": "http://localhost:11434"},
                },
            )
        ).structured_content

    assert preparation["outcome"] == "created"
    assert preparation["ui_url"] == "http://ui.test/providers/connections/usr_1"
    assert fake_api.json_sent("POST", "/providers/connections")["secrets"] == {}


def test_a_command_keeps_a_name_with_spaces_and_quotes_as_one_argument():
    command = cli_command_for(
        "infrastructure",
        "qdrant",
        display_name="Cloud 'prod'",
        capabilities=[],
        settings={"url": "https://q.example"},
        web_url="http://localhost:8080",
    )

    assert command == (
        "uv run --project apps/agent-interface ragson infrastructure add qdrant "
        "--name 'Cloud '\"'\"'prod'\"'\"'' --setting url=https://q.example"
    )


async def test_a_store_switch_reports_the_reindex_and_the_chooser(fake_api, mcp_client):
    fake_api.answer(
        "PUT",
        "/infrastructure/defaults",
        {"defaults": {"active": {}}, "reindex_started": True, "database_copy_started": False},
    )

    async with mcp_client as client:
        change = (
            await client.call_tool("set_store_defaults", {"active": {"vector_store": "usr_q"}})
        ).structured_content

    assert change["reindex_started"] is True
    assert change["store_chooser_urls"] == {
        "vector_store": "http://ui.test/infrastructure/stores/vector_store"
    }


async def test_no_tool_takes_a_secret(mcp_client):
    async with mcp_client as client:
        tools = await client.list_tools()

    parameter_names = {
        parameter for tool in tools for parameter in tool.input_schema.get("properties", {})
    }
    assert not {"secrets", "api_key", "password", "token"} & parameter_names

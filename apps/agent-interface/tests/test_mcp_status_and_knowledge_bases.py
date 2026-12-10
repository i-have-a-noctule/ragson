import httpx

HEALTH = {
    "status": "ok",
    "vector_store": True,
    "database": True,
    "graph_store": None,
    "lexical_store": True,
    "knowledge_bases": "ready",
}


async def test_a_fresh_install_asks_the_user_to_create_the_first_admin(fake_api, mcp_client):
    fake_api.answer("GET", "/health", HEALTH)
    fake_api.answer("GET", "/auth/session", {"setup_required": True, "signed_in": False})

    async with mcp_client as client:
        status = (await client.call_tool("get_status", {})).structured_content

    assert status["setup_required"] is True
    assert "ragson setup" in status["next_steps"][0]


async def test_an_unreachable_backend_says_how_to_start_it(fake_api, mcp_client):
    def refuse(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    fake_api.routes[("GET", "/health")] = refuse

    async with mcp_client as client:
        status = (await client.call_tool("get_status", {})).structured_content

    assert status["reachable"] is False
    assert "make up" in status["next_steps"][0]


async def test_a_wrong_token_is_a_tool_error_that_names_the_env_file(fake_api, mcp_client):
    fake_api.answer("GET", "/knowledge-bases", {"detail": "Not authenticated"}, status_code=401)

    async with mcp_client as client:
        outcome = await client.call_tool("list_knowledge_bases", {}, raise_on_error=False)

    assert outcome.is_error
    assert "ADMIN_API_TOKEN in .env does not match the server" in outcome.content[0].text


async def test_a_draft_uploads_inbox_files_and_returns_the_review_url(
    fake_api, mcp_client, inbox_directory
):
    (inbox_directory / "refunds.md").write_text("# Refunds")
    (inbox_directory / "returns.md").write_text("# Returns")
    fake_api.answer(
        "POST",
        "/knowledge-bases/policies/draft",
        {
            "knowledge_base_id": "policies",
            "title": "Policies",
            "mode": "create",
            "status": "pending",
        },
    )

    async with mcp_client as client:
        draft = (
            await client.call_tool(
                "create_knowledge_base_draft",
                {"knowledge_base_id": "policies", "inbox_paths": ["refunds.md", "returns.md"]},
            )
        ).structured_content

    upload = fake_api.sent("POST", "/knowledge-bases/policies/draft")[0].read()
    assert draft["status"] == "pending"
    assert draft["review_url"] == "http://ui.test/knowledge-bases/new?knowledgeBaseId=policies"
    assert b'filename="refunds.md"' in upload
    assert b'filename="returns.md"' in upload


async def test_a_draft_refuses_a_path_outside_the_inbox(fake_api, mcp_client):
    async with mcp_client as client:
        outcome = await client.call_tool(
            "create_knowledge_base_draft",
            {"knowledge_base_id": "policies", "inbox_paths": ["../secret.txt"]},
            raise_on_error=False,
        )

    assert outcome.is_error
    assert "leaves the inbox" in outcome.content[0].text
    assert fake_api.requests == []

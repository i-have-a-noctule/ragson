async def test_the_workflow_prompt_names_the_tools_in_order(mcp_client):
    async with mcp_client as client:
        prompt = await client.get_prompt(
            "compare_rag_configurations", {"goal": "Does reranking pay off?"}
        )

    text = prompt.messages[0].content.text
    tool_order = [
        "get_status",
        "list_knowledge_bases",
        "build_index",
        "list_testsets",
        "get_experiment",
    ]
    positions = [text.index(tool) for tool in tool_order]
    assert positions == sorted(positions)
    assert "Does reranking pay off?" in text


async def test_the_status_resource_reports_the_live_state(fake_api, mcp_client):
    fake_api.answer(
        "GET",
        "/health",
        {
            "status": "ok",
            "vector_store": True,
            "database": True,
            "lexical_store": True,
            "knowledge_bases": "ready",
        },
    )
    fake_api.answer("GET", "/auth/session", {"setup_required": True})

    async with mcp_client as client:
        contents = await client.read_resource("ragson://status")

    assert '"setup_required":true' in contents[0].text

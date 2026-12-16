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
    assert "docker compose logs welcome" in status["next_steps"][0]


async def test_an_unreachable_backend_says_how_to_start_it(fake_api, mcp_client):
    def refuse(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    fake_api.routes[("GET", "/health")] = refuse

    async with mcp_client as client:
        status = (await client.call_tool("get_status", {})).structured_content

    assert status["reachable"] is False
    assert "docker compose up" in status["next_steps"][0]


async def test_a_wrong_token_is_a_tool_error_that_says_how_to_fix_it(fake_api, mcp_client):
    fake_api.answer("GET", "/knowledge-bases", {"detail": "Not authenticated"}, status_code=401)

    async with mcp_client as client:
        outcome = await client.call_tool("get_knowledge_base", {}, raise_on_error=False)

    assert outcome.is_error
    assert "docker compose up -d --force-recreate" in outcome.content[0].text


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
                "upload_documents",
                {
                    "knowledge_base_id": "policies",
                    "source": {"kind": "new", "inbox_paths": ["refunds.md", "returns.md"]},
                },
            )
        ).structured_content["result"]

    upload = fake_api.sent("POST", "/knowledge-bases/policies/draft")[0].read()
    assert draft["status"] == "pending"
    assert draft["review_url"] == "http://ui.test/knowledge-bases/new?knowledgeBaseId=policies"
    assert b'filename="refunds.md"' in upload
    assert b'filename="returns.md"' in upload


async def test_a_draft_refuses_a_path_outside_the_inbox(fake_api, mcp_client):
    async with mcp_client as client:
        outcome = await client.call_tool(
            "upload_documents",
            {
                "knowledge_base_id": "policies",
                "source": {"kind": "add", "inbox_paths": ["../secret.txt"]},
            },
            raise_on_error=False,
        )

    assert outcome.is_error
    assert "leaves the inbox" in outcome.content[0].text
    assert fake_api.requests == []


async def test_the_status_holds_the_defaults_and_the_inbox_files(
    fake_api, mcp_client, inbox_directory
):
    (inbox_directory / "refunds.md").write_text("# Refunds")
    fake_api.answer("GET", "/health", HEALTH)
    fake_api.answer("GET", "/auth/session", {"setup_required": False, "signed_in": True})
    fake_api.answer("GET", "/providers/defaults", {"sources": {"llm": "connection"}})
    fake_api.answer("GET", "/infrastructure/defaults", {"active": {}})
    fake_api.answer("GET", "/experiments/execution-defaults", {"max_concurrent_runs": 4})

    async with mcp_client as client:
        status = (await client.call_tool("get_status", {})).structured_content

    assert status["execution_defaults"] == {"max_concurrent_runs": 4}
    assert [file["path"] for file in status["inbox_files"]] == ["refunds.md"]
    assert status["next_steps"] == ["Ready. Call get_knowledge_base to see what you can compare."]


async def test_the_status_adds_only_the_catalog_sections_asked(fake_api, mcp_client):
    fake_api.answer_ready_status()
    fake_api.answer("GET", "/rag/strategies/parameters", {"strategies": []})

    async with mcp_client as client:
        catalog = (
            await client.call_tool("get_status", {"catalog": ["architectures"]})
        ).structured_content["catalog"]
        without_catalog = (await client.call_tool("get_status", {})).structured_content

    assert catalog["architectures"] == {"strategies": []}
    assert catalog["index_options"] is None
    assert without_catalog["catalog"] is None
    assert len(fake_api.sent("GET", "/rag/strategies/parameters")) == 1
    assert fake_api.sent("GET", "/knowledge-bases/chunkers") == []


async def test_a_file_is_read_from_the_knowledge_base_or_its_draft(fake_api, mcp_client):
    fake_api.answer(
        "GET",
        "/knowledge-bases/docs/draft/files/refunds.md",
        {"path": "refunds.md", "content": "x" * 20_001},
    )

    async with mcp_client as client:
        file = (
            await client.call_tool(
                "get_knowledge_base",
                {"knowledge_base_id": "docs", "file_path": "refunds.md", "from_draft": True},
            )
        ).structured_content["result"]
        without_knowledge_base = await client.call_tool(
            "get_knowledge_base", {"file_path": "refunds.md"}, raise_on_error=False
        )

    assert (len(file["content"]), file["truncated"]) == (20_000, True)
    assert without_knowledge_base.is_error
    assert "pass knowledge_base_id" in without_knowledge_base.content[0].text


async def test_a_knowledge_base_shows_its_building_index_and_its_draft(fake_api, mcp_client):
    fake_api.answer(
        "GET",
        "/knowledge-bases/docs/status",
        {"id": "docs", "origin": "uploaded", "ingested": True, "documents": 2, "chunks": 9},
    )
    fake_api.answer(
        "GET",
        "/knowledge-bases/docs/indexes",
        [
            {
                "index_id": "recursive-1000-200",
                "is_default": False,
                "status": "building",
                "embedding_model": "small",
                "vector_store_connection_id": "env:chroma",
                "progress": {"step": "embedding", "done": 1, "total": 3},
            }
        ],
    )
    fake_api.answer("GET", "/knowledge-bases/docs/files", [])
    fake_api.answer("GET", "/knowledge-bases/docs/draft", {"detail": "no draft"}, status_code=404)

    async with mcp_client as client:
        detail = (
            await client.call_tool("get_knowledge_base", {"knowledge_base_id": "docs"})
        ).structured_content["result"]

    (index,) = detail["indexes"]
    assert index["progress"] == {"step": "embedding", "done": 1, "total": 3}
    assert index["delete_id"] == "small#recursive-1000-200@env:chroma"
    assert detail["draft"] is None


async def test_a_new_draft_is_read_before_its_knowledge_base_is_published(fake_api, mcp_client):
    fake_api.answer(
        "GET",
        "/knowledge-bases/policies/draft",
        {"knowledge_base_id": "policies", "title": "Policies", "mode": "create", "status": "ready"},
    )
    fake_api.answer(
        "GET", "/knowledge-bases/policies/status", {"detail": "unknown"}, status_code=404
    )

    async with mcp_client as client:
        detail = (
            await client.call_tool("get_knowledge_base", {"knowledge_base_id": "policies"})
        ).structured_content["result"]
        missing = await client.call_tool(
            "get_knowledge_base", {"knowledge_base_id": "nothing"}, raise_on_error=False
        )

    assert detail["knowledge_base"] is None
    assert detail["draft"]["status"] == "ready"
    assert missing.is_error
    assert "get_knowledge_base without an id" in missing.content[0].text


async def test_a_bundle_folder_is_imported_with_its_relative_paths(
    fake_api, mcp_client, inbox_directory
):
    bundle = inbox_directory / "bundle" / "policies"
    bundle.mkdir(parents=True)
    (bundle / "refunds.md").write_text("# Refunds")
    fake_api.answer(
        "POST",
        "/knowledge-bases/policies/draft/import",
        {"knowledge_base_id": "policies", "title": "Policies", "mode": "import", "status": "ready"},
    )

    async with mcp_client as client:
        draft = (
            await client.call_tool(
                "upload_documents",
                {
                    "knowledge_base_id": "policies",
                    "source": {"kind": "okf_bundle", "inbox_folder": "bundle"},
                },
            )
        ).structured_content["result"]

    upload = fake_api.sent("POST", "/knowledge-bases/policies/draft/import")[0].read()
    assert draft["next_step"].endswith("call upload_documents with publish.")
    assert b"policies/refunds.md" in upload


async def test_a_draft_is_published_or_discarded(fake_api, mcp_client):
    fake_api.answer(
        "POST",
        "/knowledge-bases/policies/draft/publish",
        {
            "knowledge_base_id": "policies",
            "title": "Policies",
            "mode": "create",
            "status": "published",
        },
    )
    fake_api.answer("DELETE", "/knowledge-bases/policies/draft", None)

    async with mcp_client as client:
        published = (
            await client.call_tool(
                "upload_documents", {"knowledge_base_id": "policies", "action": "publish"}
            )
        ).structured_content["result"]
        await client.call_tool(
            "upload_documents", {"knowledge_base_id": "policies", "action": "discard"}
        )
        upload_without_source = await client.call_tool(
            "upload_documents", {"knowledge_base_id": "policies"}, raise_on_error=False
        )
        publish_with_source = await client.call_tool(
            "upload_documents",
            {
                "knowledge_base_id": "policies",
                "action": "publish",
                "source": {"kind": "add", "inbox_paths": ["refunds.md"]},
            },
            raise_on_error=False,
        )

    assert published["status"] == "published"
    assert len(fake_api.sent("DELETE", "/knowledge-bases/policies/draft")) == 1
    assert "pass source" in upload_without_source.content[0].text
    assert "source is only for upload" in publish_with_source.content[0].text

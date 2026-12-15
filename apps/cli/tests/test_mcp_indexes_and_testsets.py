import httpx


async def test_an_index_build_reports_its_progress_steps_as_they_are(fake_api, legacy_client):
    fake_api.answer(
        "POST",
        "/knowledge-bases/docs/indexes",
        {
            "knowledge_base_id": "docs",
            "index_id": "recursive-1000-200",
            "status": "building",
            "vector_store_connection_id": "env:chroma",
        },
    )
    fake_api.answer(
        "GET",
        "/knowledge-bases/docs/indexes",
        [
            {
                "index_id": "recursive-1000-200",
                "is_default": False,
                "status": "building",
                "vector_store_connection_id": "env:chroma",
                "progress": {"step": "embedding_batch", "done": 1, "total": 3},
            }
        ],
    )
    fake_api.answer(
        "GET",
        "/knowledge-bases/docs/status",
        {"id": "docs", "origin": "uploaded", "ingested": True, "documents": 1, "chunks": 3},
    )
    fake_api.answer("GET", "/knowledge-bases/docs/files", [])
    chunking = {"chunker": "recursive", "chunk_size": 1000, "chunk_overlap": 200}

    async with legacy_client as client:
        started = await client.call_tool(
            "build_index", {"knowledge_base_id": "docs", "chunking": chunking}
        )
        knowledge_base = await client.call_tool("get_knowledge_base", {"knowledge_base_id": "docs"})

    assert fake_api.json_sent("POST", "/knowledge-bases/docs/indexes") == {
        "chunking": chunking,
        "replace_default": False,
    }
    assert started.structured_content["job_id"] == "recursive-1000-200@env:chroma"
    assert started.structured_content["ui_url"] == (
        "http://ui.test/knowledge-bases/docs?tab=indexes"
    )
    assert started.structured_content["next_step"].startswith("Call get_knowledge_base")
    assert knowledge_base.structured_content["result"]["indexes"][0]["progress"] == {
        "step": "embedding_batch",
        "done": 1,
        "total": 3,
    }
    assert (
        fake_api.sent("GET", "/knowledge-bases/docs/indexes")[0].url.params["every_embedding_model"]
        == "true"
    )


async def test_a_completed_generation_links_its_testset(fake_api, mcp_client):
    fake_api.answer("POST", "/testsets/generations", {"generation_id": "g1", "status": "pending"})
    fake_api.answer(
        "GET",
        "/testsets/generations/g1",
        {
            "generation_id": "g1",
            "knowledge_base_id": "docs",
            "depth": "quick",
            "status": "completed",
            "cases_kept": 12,
            "testset_id": "t1",
        },
    )

    async with mcp_client as client:
        generation = (
            await client.call_tool(
                "create_testset",
                {
                    "name": "Generated",
                    "knowledge_base_id": "docs",
                    "source": {"kind": "generate", "depth": "quick"},
                },
            )
        ).structured_content["result"]

    assert generation["testset_id"] == "t1"
    assert generation["is_finished"] is True
    assert generation["ui_url"] == "http://ui.test/testsets/t1?tab=cases"
    assert fake_api.json_sent("POST", "/testsets/generations") == {
        "knowledge_base_id": "docs",
        "depth": "quick",
        "name": "Generated",
    }


async def test_cases_without_an_id_are_added_and_with_an_id_are_changed(fake_api, mcp_client):
    fake_api.answer("POST", "/testsets/t1/cases", {"case_id": "c9"})
    fake_api.answer("PATCH", "/testsets/t1/cases/c1", {"case_id": "c1"})
    fake_api.answer("DELETE", "/testsets/t1/cases/c2", None)
    fake_api.answer(
        "GET", "/testsets/t1", {"testset_id": "t1", "name": "Refunds", "source": "manual"}
    )

    async with mcp_client as client:
        detail = (
            await client.call_tool(
                "edit_testset",
                {
                    "testset_id": "t1",
                    "edit": {
                        "upsert_cases": [
                            {"question": "Refund window?", "expected_answer": "30 days"},
                            {"case_id": "c1", "category": "refunds"},
                        ],
                        "delete_case_ids": ["c2"],
                    },
                },
            )
        ).structured_content

    assert detail["url"] == "http://ui.test/testsets/t1?tab=cases"
    assert len(fake_api.sent("DELETE", "/testsets/t1/cases/c2")) == 1
    assert fake_api.sent("PATCH", "/testsets/t1") == []

    assert fake_api.json_sent("POST", "/testsets/t1/cases") == {
        "question": "Refund window?",
        "expected_answer": "30 days",
    }
    assert fake_api.json_sent("PATCH", "/testsets/t1/cases/c1") == {"category": "refunds"}


async def test_indexes_are_built_read_and_deleted_per_vector_store(fake_api, legacy_client):
    fake_api.answer(
        "POST",
        "/knowledge-bases/docs/indexes",
        {
            "knowledge_base_id": "docs",
            "index_id": "recursive-1000-200",
            "status": "building",
            "vector_store_connection_id": "env:qdrant",
        },
    )
    fake_api.answer(
        "GET",
        "/knowledge-bases/docs/indexes",
        [
            {
                "index_id": "recursive-1000-200",
                "is_default": False,
                "status": "ready",
                "vector_store_connection_id": "env:chroma",
                "vector_store_name": "Chroma",
                "in_default_vector_store": True,
            },
            {
                "index_id": "recursive-1000-200",
                "is_default": False,
                "status": "building",
                "vector_store_connection_id": "env:qdrant",
                "vector_store_name": "Qdrant",
                "in_default_vector_store": False,
            },
        ],
    )
    fake_api.answer(
        "POST", "/knowledge-bases/docs/indexes/batch-delete", {"deleted": [], "failures": []}
    )
    chunking = {"chunker": "recursive", "chunk_size": 1000, "chunk_overlap": 200}

    async with legacy_client as client:
        started = await client.call_tool(
            "build_index",
            {
                "knowledge_base_id": "docs",
                "chunking": chunking,
                "vector_store_connection_id": "env:qdrant",
            },
        )
        await client.call_tool(
            "delete",
            {
                "kind": "indexes",
                "knowledge_base_id": "docs",
                "ids": ["small#recursive-1000-200@env:qdrant"],
            },
        )

    assert (
        fake_api.json_sent("POST", "/knowledge-bases/docs/indexes")["vector_store_connection_id"]
        == "env:qdrant"
    )
    assert started.structured_content["job_id"] == "recursive-1000-200@env:qdrant"
    assert started.structured_content["status"] == "building"
    assert fake_api.json_sent("POST", "/knowledge-bases/docs/indexes/batch-delete") == {
        "indexes": [
            {
                "index_id": "recursive-1000-200",
                "embedding_model": "small",
                "vector_store_connection_id": "env:qdrant",
            }
        ]
    }


async def test_an_index_build_task_waits_for_the_building_row_of_its_store(fake_api, mcp_client):
    ready_small = {
        "index_id": "recursive-1000-200",
        "is_default": True,
        "status": "ready",
        "embedding_model": "small",
        "vector_store_connection_id": "env:chroma",
    }
    rows = iter(
        [
            [ready_small, ready_small | {"status": "building", "embedding_model": "large"}],
            [ready_small, ready_small | {"embedding_model": "large", "is_default": False}],
        ]
    )
    fake_api.answer(
        "POST",
        "/knowledge-bases/docs/indexes",
        {
            "knowledge_base_id": "docs",
            "index_id": "recursive-1000-200",
            "status": "building",
            "vector_store_connection_id": "env:chroma",
        },
    )
    fake_api.routes[("GET", "/knowledge-bases/docs/indexes")] = lambda _: httpx.Response(
        200, json=next(rows)
    )
    chunking = {"chunker": "recursive", "chunk_size": 1000, "chunk_overlap": 200}

    async with mcp_client as client:
        build = await client.call_tool(
            "build_index",
            {
                "knowledge_base_id": "docs",
                "chunking": chunking,
                "options": {"embedding_dimensions": 512},
            },
        )

    assert fake_api.json_sent("POST", "/knowledge-bases/docs/indexes")["options"] == {
        "embedding_dimensions": 512
    }
    assert build.structured_content["status"] == "ready"
    assert len(fake_api.sent("GET", "/knowledge-bases/docs/indexes")) == 2


async def test_a_running_generation_is_read_with_get_testset(fake_api, legacy_client):
    fake_api.answer("POST", "/testsets/generations", {"generation_id": "g1", "status": "pending"})
    fake_api.answer(
        "GET",
        "/testsets/generations/g1",
        {
            "generation_id": "g1",
            "knowledge_base_id": "docs",
            "depth": "quick",
            "status": "running",
            "progress": {"step": "writing", "done": 2, "total": 12},
        },
    )

    async with legacy_client as client:
        started = (
            await client.call_tool(
                "create_testset",
                {
                    "name": "Generated",
                    "knowledge_base_id": "docs",
                    "source": {"kind": "generate", "depth": "quick"},
                },
            )
        ).structured_content["result"]
        generation = (
            await client.call_tool("get_testset", {"generation_id": started["job_id"]})
        ).structured_content["result"]
        with_testset = await client.call_tool(
            "get_testset", {"generation_id": "g1", "testset_id": "t1"}, raise_on_error=False
        )

    assert started["next_step"].startswith("Call get_testset with generation_id")
    assert (generation["status"], generation["is_finished"]) == ("running", False)
    assert generation["progress"] == {"step": "writing", "done": 2, "total": 12}
    assert with_testset.is_error
    assert "a generation is read alone" in with_testset.content[0].text


async def test_a_testset_is_listed_read_or_exported(fake_api, mcp_client):
    fake_api.answer(
        "GET",
        "/testsets",
        [{"testset_id": "t1", "name": "Refunds", "source": "manual", "case_count": 1}],
    )
    fake_api.answer(
        "GET",
        "/testsets/t1",
        {
            "testset_id": "t1",
            "name": "Refunds",
            "source": "manual",
            "cases": [{"case_id": "c1", "question": "Window?", "expected_answer": "30 days"}],
        },
    )
    fake_api.answer("GET", "/testsets/t1/export", {"cases": []})

    async with mcp_client as client:
        listing = (
            await client.call_tool("get_testset", {"knowledge_base_id": "docs"})
        ).structured_content["result"]
        detail = (await client.call_tool("get_testset", {"testset_id": "t1"})).structured_content[
            "result"
        ]
        exported = (
            await client.call_tool("get_testset", {"testset_id": "t1", "as_import_file": True})
        ).structured_content["result"]

    assert fake_api.sent("GET", "/testsets")[0].url.params["knowledge_base_id"] == "docs"
    assert listing["urls"] == {"t1": "http://ui.test/testsets/t1?tab=cases"}
    assert detail["case_count"] == 1
    assert exported["result"] == {"cases": []}


async def test_a_testset_is_written_or_imported_for_one_knowledge_base(
    fake_api, mcp_client, inbox_directory
):
    (inbox_directory / "cases.csv").write_text("question,expected_answer\nQ,A\n")
    created = {"testset_id": "t1", "name": "Refunds", "source": "manual"}
    fake_api.answer("POST", "/testsets", created, 201)
    fake_api.answer("POST", "/testsets/import-file", created, 201)

    async with mcp_client as client:
        await client.call_tool(
            "create_testset",
            {
                "name": "Refunds",
                "knowledge_base_id": "docs",
                "source": {
                    "kind": "cases",
                    "cases": [{"question": "Window?", "expected_answer": "30 days"}],
                },
            },
        )
        await client.call_tool(
            "create_testset",
            {
                "name": "Refunds",
                "knowledge_base_id": "docs",
                "source": {"kind": "file", "inbox_path": "cases.csv"},
            },
        )

    assert fake_api.json_sent("POST", "/testsets")["knowledge_base_ids"] == ["docs"]
    upload = fake_api.sent("POST", "/testsets/import-file")[0].read()
    assert b'filename="cases.csv"' in upload
    assert b'name="knowledge_base_id"' in upload

async def test_an_index_build_reports_its_progress_steps_as_they_are(fake_api, mcp_client):
    fake_api.answer(
        "POST",
        "/knowledge-bases/docs/indexes",
        {"knowledge_base_id": "docs", "index_id": "recursive-1000-200", "status": "building"},
    )
    fake_api.answer(
        "GET",
        "/knowledge-bases/docs/indexes",
        [
            {
                "index_id": "recursive-1000-200",
                "is_default": False,
                "status": "building",
                "progress": {"step": "embedding_batch", "done": 1, "total": 3},
            }
        ],
    )
    chunking = {"chunker": "recursive", "chunk_size": 1000, "chunk_overlap": 200}

    async with mcp_client as client:
        started = await client.call_tool(
            "build_index", {"knowledge_base_id": "docs", "chunking": chunking}
        )
        build = await client.call_tool(
            "get_index_build", {"knowledge_base_id": "docs", "index_id": "recursive-1000-200"}
        )

    assert fake_api.json_sent("POST", "/knowledge-bases/docs/indexes") == {
        "chunking": chunking,
        "replace_default": False,
    }
    assert started.structured_content["knowledge_base_url"] == (
        "http://ui.test/knowledge-bases/docs?tab=indexes"
    )
    assert build.structured_content["progress"] == {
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
                "generate_testset", {"knowledge_base_id": "docs", "depth": "quick"}
            )
        ).structured_content

    assert generation["testset_url"] == "http://ui.test/testsets/t1?tab=cases"
    assert generation["tracking_url"] == "http://ui.test/testsets/generate?generationId=g1"
    assert fake_api.json_sent("POST", "/testsets/generations") == {
        "knowledge_base_id": "docs",
        "depth": "quick",
    }


async def test_cases_without_an_id_are_added_and_with_an_id_are_changed(fake_api, mcp_client):
    fake_api.answer("POST", "/testsets/t1/cases", {"case_id": "c9"})
    fake_api.answer("PATCH", "/testsets/t1/cases/c1", {"case_id": "c1"})

    async with mcp_client as client:
        await client.call_tool(
            "upsert_testset_cases",
            {
                "testset_id": "t1",
                "cases": [
                    {"question": "Refund window?", "expected_answer": "30 days"},
                    {"case_id": "c1", "category": "refunds"},
                ],
            },
        )

    assert fake_api.json_sent("POST", "/testsets/t1/cases") == {
        "question": "Refund window?",
        "expected_answer": "30 days",
    }
    assert fake_api.json_sent("PATCH", "/testsets/t1/cases/c1") == {"category": "refunds"}


async def test_indexes_are_built_listed_and_deleted_per_vector_store(fake_api, mcp_client):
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
    qdrant_index = {"knowledge_base_id": "docs", "index_id": "recursive-1000-200"}

    async with mcp_client as client:
        started = await client.call_tool(
            "build_index",
            {
                "knowledge_base_id": "docs",
                "chunking": chunking,
                "vector_store_connection_id": "env:qdrant",
            },
        )
        listing = await client.call_tool("list_indexes", {"knowledge_base_id": "docs"})
        build = await client.call_tool(
            "get_index_build", {**qdrant_index, "vector_store_connection_id": "env:qdrant"}
        )
        await client.call_tool(
            "delete_indexes",
            {
                "knowledge_base_id": "docs",
                "indexes": [
                    {
                        "index_id": "recursive-1000-200",
                        "embedding_model": "small",
                        "vector_store_connection_id": "env:qdrant",
                    }
                ],
            },
        )

    assert (
        fake_api.json_sent("POST", "/knowledge-bases/docs/indexes")["vector_store_connection_id"]
        == "env:qdrant"
    )
    assert started.structured_content["vector_store_connection_id"] == "env:qdrant"
    assert [row["vector_store_name"] for row in listing.structured_content["indexes"]] == [
        "Chroma",
        "Qdrant",
    ]
    assert build.structured_content["status"] == "building"
    assert fake_api.json_sent("POST", "/knowledge-bases/docs/indexes/batch-delete") == {
        "indexes": [
            {
                "index_id": "recursive-1000-200",
                "embedding_model": "small",
                "vector_store_connection_id": "env:qdrant",
            }
        ]
    }


async def test_an_index_build_is_read_for_the_embedding_model_it_names(fake_api, mcp_client):
    fake_api.answer(
        "GET",
        "/knowledge-bases/docs/indexes",
        [
            {
                "index_id": "recursive-1000-200",
                "is_default": True,
                "status": "ready",
                "embedding_model": "small",
                "in_default_vector_store": True,
            },
            {
                "index_id": "recursive-1000-200",
                "is_default": False,
                "status": "building",
                "embedding_model": "large",
                "in_default_vector_store": True,
            },
        ],
    )

    async with mcp_client as client:
        build = await client.call_tool(
            "get_index_build",
            {
                "knowledge_base_id": "docs",
                "index_id": "recursive-1000-200",
                "embedding_model": "large",
            },
        )

    assert build.structured_content["status"] == "building"

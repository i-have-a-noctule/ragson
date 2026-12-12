VARIABLES = [
    {"name": "question", "description": "The question of the case."},
    {"name": "answer", "description": "The answer of the contender."},
]
BUILT_IN_IDS = ["concise", "same_language", "cites_a_source", "safe_refusal"]
SAVED = {
    "evaluator_id": "evl_0123456789ab",
    "source": "saved",
    "name": "Names the policy",
    "description": "",
    "instruction": "Does {{answer}} name the policy number?",
    "pass_criterion": "It names one.",
    "fail_criterion": "It names none.",
    "version": "1a2b3c4d5e6f",
    "updated_at": "2026-12-11T10:00:00Z",
}
EVALUATORS = {
    "variables": VARIABLES,
    "evaluators": [
        SAVED | {"evaluator_id": evaluator_id, "source": "built_in", "updated_at": None}
        for evaluator_id in BUILT_IN_IDS
    ]
    + [SAVED],
}
EVALUATOR = {
    "name": "Names the policy",
    "instruction": "Does {{answer}} name the policy number?",
    "pass_criterion": "It names one.",
    "fail_criterion": "It names none.",
}
REPORT = {"status": "running", "progress": {"total_runs": 2, "finished_runs": 0}}


async def test_the_catalog_lists_the_built_in_evaluators(fake_api, mcp_client):
    fake_api.answer_ready_status()
    fake_api.answer("GET", "/evaluators", EVALUATORS)

    async with mcp_client as client:
        catalog = (
            await client.call_tool("get_status", {"catalog": ["evaluators"]})
        ).structured_content["catalog"]

    listed_ids = [entry["evaluator_id"] for entry in catalog["evaluators"]["evaluators"]]
    assert listed_ids[:4] == BUILT_IN_IDS
    assert catalog["evaluators"]["variables"] == VARIABLES


async def test_an_evaluator_is_created_without_an_id_and_updated_with_one(fake_api, mcp_client):
    fake_api.answer("POST", "/evaluators", SAVED, 201)
    fake_api.answer("PUT", "/evaluators/evl_0123456789ab", SAVED)

    async with mcp_client as client:
        created = (
            await client.call_tool("save_evaluator", {"evaluator": EVALUATOR})
        ).structured_content
        await client.call_tool(
            "save_evaluator", {"evaluator": EVALUATOR, "evaluator_id": "evl_0123456789ab"}
        )

    assert fake_api.json_sent("POST", "/evaluators") == EVALUATOR | {"description": ""}
    assert fake_api.json_sent("PUT", "/evaluators/evl_0123456789ab")["name"] == "Names the policy"
    assert created["ui_url"] == "http://ui.test/prompts/evaluators/evl_0123456789ab"
    assert "evaluator_ids" in created["next_step"]


async def test_an_unknown_placeholder_names_the_valid_ones(fake_api, mcp_client):
    fake_api.answer(
        "POST",
        "/evaluators",
        {
            "detail": [
                {
                    "loc": ["body", "instruction"],
                    "msg": "Value error, unknown placeholders questoin; use one of answer, "
                    "category, expected_answer, expected_sources, passages, question",
                }
            ]
        },
        422,
    )

    async with mcp_client as client:
        outcome = await client.call_tool(
            "save_evaluator",
            {"evaluator": EVALUATOR | {"instruction": "Is {{questoin}} answered?"}},
            raise_on_error=False,
        )

    assert outcome.is_error
    assert "use one of answer, category" in outcome.content[0].text
    assert "question" in outcome.content[0].text


async def test_a_built_in_evaluator_stays_when_deleted(fake_api, mcp_client):
    outcome = {
        "deleted": [],
        "failures": [{"id": "concise", "detail": "built-in evaluators can not be changed"}],
    }
    fake_api.answer("POST", "/evaluators/batch-delete", outcome)

    async with mcp_client as client:
        result = (
            await client.call_tool("delete", {"kind": "evaluators", "ids": ["concise"]})
        ).structured_content

    assert fake_api.json_sent("POST", "/evaluators/batch-delete") == {"evaluator_ids": ["concise"]}
    assert result["failures"][0]["id"] == "concise"


async def test_an_experiment_sends_the_source_of_each_evaluator(fake_api, legacy_client):
    fake_api.answer("GET", "/evaluators", EVALUATORS)
    fake_api.answer("POST", "/experiments", {"experiment_id": "e1", "status": "running"}, 202)
    fake_api.answer("GET", "/experiments/e1/report", REPORT)
    experiment = {
        "name": "Policies",
        "knowledge_base_id": "docs",
        "testset_id": "t1",
        "contenders": [{"contender_id": "a", "strategy": "simple"}],
    }

    async with legacy_client as client:
        await client.call_tool(
            "create_experiment",
            {"experiment": experiment, "evaluator_ids": ["evl_0123456789ab", "concise"]},
        )
        unknown = await client.call_tool(
            "create_experiment",
            {"experiment": experiment, "evaluator_ids": ["missing"]},
            raise_on_error=False,
        )

    assert fake_api.json_sent("POST", "/experiments")["evaluators"] == [
        {"source": "saved", "evaluator_id": "evl_0123456789ab"},
        {"source": "built_in", "evaluator_id": "concise"},
    ]
    assert unknown.is_error
    assert "no evaluator missing" in unknown.content[0].text
    assert len(fake_api.sent("POST", "/experiments")) == 1


async def test_a_rescore_keeps_or_replaces_the_evaluators(fake_api, legacy_client):
    fake_api.answer("POST", "/experiments/e1/rescore", {"experiment_id": "e1", "status": "running"})
    fake_api.answer("GET", "/experiments/e1/report", REPORT)

    async with legacy_client as client:
        await client.call_tool("rescore_experiment", {"experiment_id": "e1"})
        await client.call_tool("rescore_experiment", {"experiment_id": "e1", "evaluator_ids": []})

    kept, replaced = fake_api.sent("POST", "/experiments/e1/rescore")
    assert kept.content == b""
    assert fake_api.json_sent("POST", "/experiments/e1/rescore") == {"evaluators": []}
    assert replaced.content != b""
    assert fake_api.sent("GET", "/evaluators") == []

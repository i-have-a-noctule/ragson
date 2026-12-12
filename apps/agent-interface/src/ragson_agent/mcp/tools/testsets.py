import mimetypes
from typing import Annotated, Literal

from fastmcp import Context, FastMCP
from pydantic import Field, JsonValue

from ragson_agent.mcp.annotations import CHANGES, CREATES, DESTRUCTIVE, READ_ONLY
from ragson_agent.mcp.errors import MissingArgumentError
from ragson_agent.mcp.payloads import items_of, segment
from ragson_agent.mcp.schemas.common import ApiPayload, ProviderSelection
from ragson_agent.mcp.schemas.jobs import JobReport
from ragson_agent.mcp.schemas.testsets import (
    TestsetCaseChange,
    TestsetCaseInput,
    TestsetDetail,
    TestsetGenerationSubmissionView,
    TestsetListing,
    TestsetRow,
    TestsetView,
)
from ragson_agent.mcp.services import AgentServices, services_of
from ragson_agent.mcp.tool_errors import api_errors_to_tool_errors
from ragson_agent.mcp.tools.jobs import read_job
from ragson_agent.schemas import UploadFile

LISTED_CASES = 50
MAXIMUM_LISTED_CASES = 500
DEFAULT_CONTENT_TYPE = "application/octet-stream"

TestsetId = Annotated[str, Field(min_length=1, description="A testset id from get_testset.")]
TestsetDepth = Literal["quick", "balanced", "extensive"]


async def get_testset(
    ctx: Context,
    testset_id: Annotated[
        str | None, Field(description="Leave it out to list the testsets.")
    ] = None,
    knowledge_base_id: Annotated[
        str | None, Field(description="Without testset_id, list only the testsets of this one.")
    ] = None,
    *,
    as_import_file: Annotated[
        bool, Field(description="Return the testset in the file format that imports read.")
    ] = False,
    case_limit: Annotated[int, Field(ge=0, le=MAXIMUM_LISTED_CASES)] = LISTED_CASES,
) -> TestsetListing | TestsetDetail | ApiPayload:
    """List the testsets, or read one with its first cases (50 by default)."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        if testset_id is None:
            if as_import_file:
                raise MissingArgumentError(
                    argument="testset_id", reason="as_import_file exports one testset"
                )
            return await _testset_listing(services, knowledge_base_id)
        path = f"/testsets/{segment(testset_id)}"
        if as_import_file:
            return ApiPayload(result=await services.api.get(f"{path}/export"))
        testset = TestsetView.model_validate(await services.api.get(path))
    return _detail_of(services, testset, case_limit)


async def _testset_listing(
    services: AgentServices, knowledge_base_id: str | None
) -> TestsetListing:
    rows = await services.api.get("/testsets", params={"knowledge_base_id": knowledge_base_id})
    testsets = [TestsetRow.model_validate(row) for row in items_of(rows)]
    return TestsetListing(
        testsets=testsets,
        urls={row.testset_id: services.urls.testset(row.testset_id) for row in testsets},
    )


async def create_testset(
    name: Annotated[str, Field(min_length=1)],
    knowledge_base_ids: Annotated[list[str], Field(min_length=1)],
    cases: list[TestsetCaseInput],
    ctx: Context,
    description: str = "",
) -> TestsetDetail:
    """Create a testset from questions and expected answers written for a knowledge base."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        testset = TestsetView.model_validate(
            await services.api.post(
                "/testsets",
                json={
                    "name": name,
                    "description": description,
                    "knowledge_base_ids": list(knowledge_base_ids),
                    "cases": [case.model_dump() for case in cases],
                },
            )
        )
    return _detail_of(services, testset, LISTED_CASES)


async def import_testset_file(
    inbox_path: Annotated[str, Field(min_length=1, description="A CSV or JSON file in the inbox.")],
    knowledge_base_id: Annotated[str, Field(min_length=1)],
    ctx: Context,
    name: str | None = None,
) -> TestsetDetail:
    """Import a testset file from the inbox for one knowledge base."""
    services = services_of(ctx)
    form = {"knowledge_base_id": knowledge_base_id} | ({"name": name} if name else {})
    with api_errors_to_tool_errors():
        path = services.inbox.resolve(inbox_path)
        content_type, _ = mimetypes.guess_type(path.name)
        upload = UploadFile(
            field_name="file",
            file_name=path.name,
            content=path.read_bytes(),
            content_type=content_type or DEFAULT_CONTENT_TYPE,
        )
        testset = TestsetView.model_validate(
            await services.api.upload("/testsets/import-file", files=[upload], form=form)
        )
    return _detail_of(services, testset, LISTED_CASES)


async def generate_testset(
    knowledge_base_id: Annotated[str, Field(min_length=1)],
    ctx: Context,
    depth: TestsetDepth = "balanced",
    name: str | None = None,
    language_model: ProviderSelection | None = None,
) -> JobReport:
    """Generate a testset from a knowledge base with a language model. Returns the job at once.

    Read it with get_job (kind testset_generation) until status is completed. Give the user
    ui_url.
    """
    services = services_of(ctx)
    body: dict[str, JsonValue] = {"knowledge_base_id": knowledge_base_id, "depth": depth}
    if name:
        body["name"] = name
    if language_model is not None:
        body["language_model"] = language_model.model_dump()
    with api_errors_to_tool_errors():
        submission = TestsetGenerationSubmissionView.model_validate(
            await services.api.post("/testsets/generations", json=body)
        )
        return await read_job(
            services,
            kind="testset_generation",
            job_id=submission.generation_id,
            knowledge_base_id=knowledge_base_id,
        )


async def update_testset(
    testset_id: TestsetId,
    ctx: Context,
    name: str | None = None,
    description: str | None = None,
    knowledge_base_ids: list[str] | None = None,
) -> TestsetDetail:
    """Rename a testset, change its description, or assign it to other knowledge bases."""
    services = services_of(ctx)
    path = f"/testsets/{segment(testset_id)}"
    with api_errors_to_tool_errors():
        if name is not None or description is not None:
            await services.api.patch(path, json={"name": name, "description": description})
        if knowledge_base_ids is not None:
            await services.api.put(
                f"{path}/knowledge-bases", json={"knowledge_base_ids": knowledge_base_ids}
            )
        testset = TestsetView.model_validate(await services.api.get(path))
    return _detail_of(services, testset, LISTED_CASES)


async def upsert_testset_cases(
    testset_id: TestsetId,
    cases: Annotated[list[TestsetCaseChange], Field(min_length=1)],
    ctx: Context,
) -> ApiPayload:
    """Add cases (no case_id) or change cases (with case_id) of a testset."""
    services = services_of(ctx)
    path = f"/testsets/{segment(testset_id)}/cases"
    saved: list[JsonValue] = []
    with api_errors_to_tool_errors():
        for case in cases:
            fields = case.model_dump(exclude={"case_id"}, exclude_none=True)
            if case.case_id is None:
                saved.append(await services.api.post(path, json=fields))
            else:
                saved.append(
                    await services.api.patch(f"{path}/{segment(case.case_id)}", json=fields)
                )
    return ApiPayload(result=saved, ui_url=services.urls.testset(testset_id))


async def delete_testset_cases(
    testset_id: TestsetId,
    case_ids: Annotated[list[str], Field(min_length=1)],
    ctx: Context,
) -> ApiPayload:
    """Delete cases of a testset. This cannot be undone: confirm with the user."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        for case_id in case_ids:
            await services.api.delete(f"/testsets/{segment(testset_id)}/cases/{segment(case_id)}")
    deleted: list[JsonValue] = list(case_ids)
    return ApiPayload(result={"deleted": deleted}, ui_url=services.urls.testset(testset_id))


async def delete_testsets(
    testset_ids: Annotated[list[str], Field(min_length=1)], ctx: Context
) -> ApiPayload:
    """Delete testsets. This cannot be undone: confirm with the user."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        outcome = await services.api.post(
            "/testsets/batch-delete", json={"testset_ids": testset_ids}
        )
    return ApiPayload(result=outcome)


def _detail_of(services: AgentServices, testset: TestsetView, case_limit: int) -> TestsetDetail:
    return TestsetDetail(
        testset_id=testset.testset_id,
        name=testset.name,
        description=testset.description,
        source=testset.source,
        knowledge_base_ids=testset.knowledge_base_ids,
        case_count=len(testset.cases),
        cases=testset.cases[:case_limit],
        url=services.urls.testset(testset.testset_id),
    )


def register_testset_tools(mcp: FastMCP) -> None:
    mcp.tool(get_testset, annotations=READ_ONLY)
    mcp.tool(create_testset, annotations=CREATES)
    mcp.tool(import_testset_file, annotations=CREATES)
    mcp.tool(generate_testset, annotations=CREATES)
    mcp.tool(update_testset, annotations=CHANGES)
    mcp.tool(upsert_testset_cases, annotations=CHANGES)
    mcp.tool(delete_testset_cases, annotations=DESTRUCTIVE)
    mcp.tool(delete_testsets, annotations=DESTRUCTIVE)

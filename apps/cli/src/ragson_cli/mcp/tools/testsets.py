import mimetypes
from functools import partial
from typing import Annotated

from fastmcp import Context, FastMCP
from pydantic import Field, JsonValue

from ragson_cli.mcp.annotations import CHANGES, CREATES, READ_ONLY
from ragson_cli.mcp.errors import ConflictingArgumentsError, MissingArgumentError
from ragson_cli.mcp.job_reports import read_job
from ragson_cli.mcp.job_waiting import LONG_JOB_TASK, finished_in_task
from ragson_cli.mcp.payloads import items_of, segment
from ragson_cli.mcp.schemas.common import ApiPayload
from ragson_cli.mcp.schemas.jobs import JobReport
from ragson_cli.mcp.schemas.testsets import (
    GeneratedCases,
    TestsetDetail,
    TestsetEdit,
    TestsetFile,
    TestsetGenerationSubmissionView,
    TestsetListing,
    TestsetRow,
    TestsetSource,
    TestsetView,
)
from ragson_cli.mcp.services import AgentServices, services_of
from ragson_cli.mcp.tool_activity import reports_task_failure
from ragson_cli.mcp.tool_errors import api_errors_to_tool_errors
from ragson_cli.schemas import UploadFile

LISTED_CASES = 50
MAXIMUM_LISTED_CASES = 500
DEFAULT_CONTENT_TYPE = "application/octet-stream"

TestsetId = Annotated[str, Field(min_length=1, description="A testset id from get_testset.")]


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
    generation_id: Annotated[
        str | None,
        Field(description="The job_id of a testset generation: read its status and progress."),
    ] = None,
) -> TestsetListing | TestsetDetail | ApiPayload | JobReport:
    """List the testsets, read one with its first cases (50 by default), or read a testset
    generation while it runs."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        if generation_id is not None:
            if testset_id is not None or as_import_file:
                raise ConflictingArgumentsError(
                    arguments=["generation_id", "testset_id or as_import_file"],
                    reason="a generation is read alone",
                )
            return await read_job(
                services,
                kind="testset_generation",
                job_id=generation_id,
                knowledge_base_id=knowledge_base_id,
            )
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
    knowledge_base_id: Annotated[str, Field(min_length=1)],
    source: TestsetSource,
    ctx: Context,
) -> TestsetDetail | JobReport:
    """Create a testset for one knowledge base.

    source.kind cases saves written questions and expected answers, file imports a CSV or JSON
    file from the inbox, and generate asks a language model to write the cases. Generate runs as
    an MCP task when the client asks for one; otherwise it returns the job at once: read it with
    get_testset(generation_id=job_id) until status is completed.
    """
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        if isinstance(source, GeneratedCases):
            started = await _start_generation(services, name, knowledge_base_id, source)
            return await finished_in_task(
                ctx,
                started,
                partial(
                    read_job,
                    services,
                    kind="testset_generation",
                    job_id=started.job_id,
                    knowledge_base_id=knowledge_base_id,
                ),
                poll_interval_seconds=services.settings.job_poll_seconds,
            )
        if isinstance(source, TestsetFile):
            testset = await _import_file(services, name, knowledge_base_id, source)
        else:
            testset = await services.api.post(
                "/testsets",
                json={
                    "name": name,
                    "description": source.description,
                    "knowledge_base_ids": [knowledge_base_id],
                    "cases": [case.model_dump(exclude_none=True) for case in source.cases],
                },
            )
    return _detail_of(services, TestsetView.model_validate(testset), LISTED_CASES)


async def edit_testset(testset_id: TestsetId, edit: TestsetEdit, ctx: Context) -> TestsetDetail:
    """Rename a testset, change its description or knowledge bases, add or change cases, or
    delete cases. Confirm a case deletion with the user first: it can not be undone."""
    services = services_of(ctx)
    path = f"/testsets/{segment(testset_id)}"
    with api_errors_to_tool_errors():
        if edit.name is not None or edit.description is not None:
            await services.api.patch(
                path, json={"name": edit.name, "description": edit.description}
            )
        if edit.knowledge_base_ids is not None:
            await services.api.put(
                f"{path}/knowledge-bases", json={"knowledge_base_ids": edit.knowledge_base_ids}
            )
        for case in edit.upsert_cases:
            fields = case.model_dump(exclude={"case_id"}, exclude_none=True)
            if case.case_id is None:
                await services.api.post(f"{path}/cases", json=fields)
            else:
                await services.api.patch(f"{path}/cases/{segment(case.case_id)}", json=fields)
        for case_id in edit.delete_case_ids:
            await services.api.delete(f"{path}/cases/{segment(case_id)}")
        testset = TestsetView.model_validate(await services.api.get(path))
    return _detail_of(services, testset, LISTED_CASES)


async def _import_file(
    services: AgentServices, name: str, knowledge_base_id: str, source: TestsetFile
) -> JsonValue:
    file = services.inbox.resolve(source.inbox_path)
    content_type, _ = mimetypes.guess_type(file.name)
    upload = UploadFile(
        field_name="file",
        file_name=file.name,
        content=file.read_bytes(),
        content_type=content_type or DEFAULT_CONTENT_TYPE,
    )
    return await services.api.upload(
        "/testsets/import-file",
        files=[upload],
        form={"knowledge_base_id": knowledge_base_id, "name": name},
    )


async def _start_generation(
    services: AgentServices, name: str, knowledge_base_id: str, source: GeneratedCases
) -> JobReport:
    body: dict[str, JsonValue] = {
        "knowledge_base_id": knowledge_base_id,
        "depth": source.depth,
        "name": name,
    }
    if source.language_model is not None:
        body["language_model"] = source.language_model.model_dump()
    submission = TestsetGenerationSubmissionView.model_validate(
        await services.api.post("/testsets/generations", json=body)
    )
    return await read_job(
        services,
        kind="testset_generation",
        job_id=submission.generation_id,
        knowledge_base_id=knowledge_base_id,
    )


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
    mcp.tool(reports_task_failure(create_testset), annotations=CREATES, task=LONG_JOB_TASK)
    mcp.tool(edit_testset, annotations=CHANGES)

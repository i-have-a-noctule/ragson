from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    Header,
    HTTPException,
    Query,
    Response,
    UploadFile,
    status,
)
from fastapi.sse import EventSourceResponse, ServerSentEvent

from ragson_server.api.batch_deletion import BatchDeletion
from ragson_server.api.schemas import BatchDeleteResult
from ragson_server.api.testsets.dependencies import (
    get_testset_generation_events,
    get_testset_generation_service,
    get_testset_service,
    requested_generation_model,
    testset_errors_to_http,
    testset_generation_errors_to_http,
)
from ragson_server.api.testsets.schemas import (
    TESTSET_GENERATION_STATUS_URL_TEMPLATE,
    TestsetBatchDeleteRequest,
    TestsetGenerationSubmission,
)
from ragson_server.application.providers.role_schemas import ProviderSelection
from ragson_server.application.testset_generation.events import GenerationEvents
from ragson_server.application.testset_generation.schemas import (
    GenerationImages,
    TestsetGeneration,
    TestsetGenerationRequest,
)
from ragson_server.application.testset_generation.service import TestsetGenerationService
from ragson_server.application.testsets.schemas import (
    KnowledgeBaseAssignment,
    TestsetCaseDraft,
    TestsetCasePatch,
    TestsetDraft,
    TestsetPatch,
)
from ragson_server.application.testsets.service import TestsetService
from ragson_server.composition import get_settings
from ragson_server.config import Settings
from ragson_server.infrastructure.app_database.schemas import (
    MAXIMUM_TESTSET_NAME_LENGTH,
    MAXIMUM_TESTSET_PAGE_SIZE,
    Testset,
    TestsetCase,
    TestsetSummary,
    TestsetSummaryQuery,
)
from ragson_server.infrastructure.testsets.schemas import TestsetFile
from ragson_server.logging_config import get_logger

router = APIRouter(prefix="/testsets", tags=["testsets"])

logger = get_logger(__name__)

BYTES_PER_MEGABYTE = 1_000_000
DEFAULT_UPLOAD_NAME = "testset"
# Wire contract with apps/console (features/testsets/api/generation-event-stream.ts).
GENERATION_EVENT_NAME = "generation"
SETTLED_EVENT_NAME = "settled"


@router.get("", response_model=list[TestsetSummary])
async def list_testsets(
    knowledge_base_id: str | None = Query(default=None, min_length=1),
    limit: int = Query(default=MAXIMUM_TESTSET_PAGE_SIZE, ge=1, le=MAXIMUM_TESTSET_PAGE_SIZE),
    testsets: TestsetService = Depends(get_testset_service),
) -> list[TestsetSummary]:
    with testset_errors_to_http():
        return list(
            await testsets.list_testsets(
                TestsetSummaryQuery(knowledge_base_id=knowledge_base_id, limit=limit)
            )
        )


@router.post("", status_code=status.HTTP_201_CREATED, response_model=Testset)
async def create_testset(
    draft: TestsetDraft, testsets: TestsetService = Depends(get_testset_service)
) -> Testset:
    with testset_errors_to_http():
        return await testsets.create_testset(draft)


@router.post("/import", status_code=status.HTTP_201_CREATED, response_model=Testset)
async def import_testset(
    testset_file: TestsetFile, testsets: TestsetService = Depends(get_testset_service)
) -> Testset:
    with testset_errors_to_http():
        return await testsets.import_testset(testset_file)


@router.post("/import-file", status_code=status.HTTP_201_CREATED, response_model=Testset)
async def import_testset_file(
    file: Annotated[UploadFile, File()],
    knowledge_base_id: Annotated[str, Form(min_length=1)],
    name: Annotated[str | None, Form(min_length=1, max_length=MAXIMUM_TESTSET_NAME_LENGTH)] = None,
    testsets: TestsetService = Depends(get_testset_service),
    settings: Settings = Depends(get_settings),
) -> Testset:
    maximum_bytes = settings.testset_upload_max_bytes
    content = await file.read(maximum_bytes + 1)
    if len(content) > maximum_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"Testset files are limited to {maximum_bytes / BYTES_PER_MEGABYTE:g} MB.",
        )
    with testset_errors_to_http():
        return await testsets.import_uploaded(
            file.filename or DEFAULT_UPLOAD_NAME,
            content,
            knowledge_base_id=knowledge_base_id,
            name=name,
        )


@router.post(
    "/generations",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=TestsetGenerationSubmission,
)
async def start_testset_generation(
    request: TestsetGenerationRequest,
    generations: TestsetGenerationService = Depends(get_testset_generation_service),
) -> TestsetGenerationSubmission:
    with testset_generation_errors_to_http():
        generation = await generations.start(request)
    return TestsetGenerationSubmission(
        generation_id=generation.generation_id,
        status=generation.status,
        status_url=TESTSET_GENERATION_STATUS_URL_TEMPLATE.format(
            generation_id=generation.generation_id
        ),
    )


@router.get("/generations", response_model=list[TestsetGeneration])
def list_testset_generations(
    generations: TestsetGenerationService = Depends(get_testset_generation_service),
) -> list[TestsetGeneration]:
    return generations.list_all()


# Before the routes of one generation, which would read "images" as its id.
@router.get("/generations/images", response_model=GenerationImages)
async def get_generation_images(
    knowledge_base_id: Annotated[str, Query(min_length=1)],
    language_model: ProviderSelection | None = Depends(requested_generation_model),
    generations: TestsetGenerationService = Depends(get_testset_generation_service),
) -> GenerationImages:
    with testset_generation_errors_to_http():
        return await generations.images_of(knowledge_base_id, language_model)


@router.post("/generations/{generation_id}/cancel", response_model=TestsetGeneration)
async def cancel_testset_generation(
    generation_id: str,
    generations: TestsetGenerationService = Depends(get_testset_generation_service),
) -> TestsetGeneration:
    with testset_generation_errors_to_http():
        return await generations.cancel(generation_id)


@router.get("/generations/{generation_id}/events", response_class=EventSourceResponse)
async def stream_testset_generation_events(
    events: GenerationEvents = Depends(get_testset_generation_events),
    last_event_id: Annotated[str | None, Header(alias="Last-Event-ID")] = None,
) -> AsyncIterator[ServerSentEvent]:
    """The live activity of a generation: the events after Last-Event-ID, then `settled`."""
    async for numbered in events.follow(after=events.number_after(last_event_id)):
        yield ServerSentEvent(
            id=events.event_id(numbered),
            event=GENERATION_EVENT_NAME,
            raw_data=numbered.event.model_dump_json(),
        )
    yield ServerSentEvent(event=SETTLED_EVENT_NAME, raw_data="{}")


@router.get("/generations/{generation_id}", response_model=TestsetGeneration)
def get_testset_generation(
    generation_id: str,
    generations: TestsetGenerationService = Depends(get_testset_generation_service),
) -> TestsetGeneration:
    with testset_generation_errors_to_http():
        return generations.get(generation_id)


@router.post("/batch-delete", response_model=BatchDeleteResult)
async def batch_delete_testsets(
    request: TestsetBatchDeleteRequest, testsets: TestsetService = Depends(get_testset_service)
) -> BatchDeleteResult:
    batch = BatchDeletion()
    for testset_id in request.testset_ids:
        with batch.deleting(testset_id), testset_errors_to_http():
            await testsets.delete_testset(testset_id)
    result = batch.result()
    logger.info(
        "testsets_batch_deleted",
        deleted=result.deleted,
        failed=[failure.id for failure in result.failures],
    )
    return result


@router.get("/{testset_id}", response_model=Testset)
async def get_testset(
    testset_id: str, testsets: TestsetService = Depends(get_testset_service)
) -> Testset:
    with testset_errors_to_http():
        return await testsets.get_testset(testset_id)


@router.get("/{testset_id}/export", response_model=TestsetFile)
async def export_testset(
    testset_id: str, testsets: TestsetService = Depends(get_testset_service)
) -> TestsetFile:
    with testset_errors_to_http():
        return await testsets.export_testset(testset_id)


@router.patch("/{testset_id}", response_model=Testset)
async def update_testset(
    testset_id: str, patch: TestsetPatch, testsets: TestsetService = Depends(get_testset_service)
) -> Testset:
    with testset_errors_to_http():
        return await testsets.update_testset(testset_id, patch)


@router.delete("/{testset_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_testset(
    testset_id: str, testsets: TestsetService = Depends(get_testset_service)
) -> Response:
    with testset_errors_to_http():
        await testsets.delete_testset(testset_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/{testset_id}/knowledge-bases", response_model=Testset)
async def assign_knowledge_bases(
    testset_id: str,
    assignment: KnowledgeBaseAssignment,
    testsets: TestsetService = Depends(get_testset_service),
) -> Testset:
    with testset_errors_to_http():
        return await testsets.assign_knowledge_bases(testset_id, assignment)


@router.post("/{testset_id}/cases", status_code=status.HTTP_201_CREATED, response_model=TestsetCase)
async def add_case(
    testset_id: str,
    draft: TestsetCaseDraft,
    testsets: TestsetService = Depends(get_testset_service),
) -> TestsetCase:
    with testset_errors_to_http():
        return await testsets.add_case(testset_id, draft)


@router.patch("/{testset_id}/cases/{case_id}", response_model=TestsetCase)
async def update_case(
    testset_id: str,
    case_id: str,
    patch: TestsetCasePatch,
    testsets: TestsetService = Depends(get_testset_service),
) -> TestsetCase:
    with testset_errors_to_http():
        return await testsets.update_case(testset_id, case_id, patch)


@router.delete("/{testset_id}/cases/{case_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_case(
    testset_id: str, case_id: str, testsets: TestsetService = Depends(get_testset_service)
) -> Response:
    with testset_errors_to_http():
        await testsets.delete_case(testset_id, case_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)

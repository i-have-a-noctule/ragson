import asyncio
from functools import partial
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Response,
    UploadFile,
    status,
)

from rag_server.api.batch_deletion import BatchDeletion
from rag_server.api.datasets.dependencies import (
    dataset_errors_to_http,
    dataset_generation_errors_to_http,
    get_dataset_generation_service,
    get_dataset_service,
)
from rag_server.api.datasets.schemas import (
    DATASET_GENERATION_STATUS_URL_TEMPLATE,
    DatasetBatchDeleteRequest,
    DatasetGenerationSubmission,
)
from rag_server.api.schemas import BatchDeleteResult
from rag_server.application.dataset_generation.schemas import (
    DatasetGeneration,
    DatasetGenerationRequest,
)
from rag_server.application.dataset_generation.service import DatasetGenerationService
from rag_server.application.datasets.schemas import (
    DatasetCaseDraft,
    DatasetCasePatch,
    DatasetDraft,
    DatasetPatch,
    KnowledgeBaseAssignment,
)
from rag_server.application.datasets.service import DatasetService
from rag_server.composition import get_settings
from rag_server.config import Settings
from rag_server.infrastructure.app_database.schemas import (
    MAXIMUM_DATASET_NAME_LENGTH,
    MAXIMUM_DATASET_PAGE_SIZE,
    Dataset,
    DatasetCase,
    DatasetSummary,
    DatasetSummaryQuery,
)
from rag_server.infrastructure.datasets.schemas import DatasetFile
from rag_server.logging_config import get_logger

router = APIRouter(prefix="/datasets", tags=["datasets"])

logger = get_logger(__name__)

BYTES_PER_MEGABYTE = 1_000_000
DEFAULT_UPLOAD_NAME = "dataset"


@router.get("", response_model=list[DatasetSummary])
def list_datasets(
    knowledge_base_id: str | None = Query(default=None, min_length=1),
    limit: int = Query(default=MAXIMUM_DATASET_PAGE_SIZE, ge=1, le=MAXIMUM_DATASET_PAGE_SIZE),
    datasets: DatasetService = Depends(get_dataset_service),
) -> list[DatasetSummary]:
    with dataset_errors_to_http():
        return list(
            datasets.list_datasets(
                DatasetSummaryQuery(knowledge_base_id=knowledge_base_id, limit=limit)
            )
        )


@router.post("", status_code=status.HTTP_201_CREATED, response_model=Dataset)
def create_dataset(
    draft: DatasetDraft, datasets: DatasetService = Depends(get_dataset_service)
) -> Dataset:
    with dataset_errors_to_http():
        return datasets.create_dataset(draft)


@router.post("/import", status_code=status.HTTP_201_CREATED, response_model=Dataset)
def import_dataset(
    dataset_file: DatasetFile, datasets: DatasetService = Depends(get_dataset_service)
) -> Dataset:
    with dataset_errors_to_http():
        return datasets.import_dataset(dataset_file)


@router.post("/import-file", status_code=status.HTTP_201_CREATED, response_model=Dataset)
async def import_dataset_file(
    file: Annotated[UploadFile, File()],
    knowledge_base_id: Annotated[str, Form(min_length=1)],
    name: Annotated[str | None, Form(min_length=1, max_length=MAXIMUM_DATASET_NAME_LENGTH)] = None,
    datasets: DatasetService = Depends(get_dataset_service),
    settings: Settings = Depends(get_settings),
) -> Dataset:
    maximum_bytes = settings.dataset_upload_max_bytes
    content = await file.read(maximum_bytes + 1)
    if len(content) > maximum_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"Dataset files are limited to {maximum_bytes / BYTES_PER_MEGABYTE:g} MB.",
        )
    with dataset_errors_to_http():
        return await asyncio.to_thread(
            partial(
                datasets.import_uploaded,
                file.filename or DEFAULT_UPLOAD_NAME,
                content,
                knowledge_base_id=knowledge_base_id,
                name=name,
            )
        )


@router.post(
    "/generations",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=DatasetGenerationSubmission,
)
async def start_dataset_generation(
    request: DatasetGenerationRequest,
    generations: DatasetGenerationService = Depends(get_dataset_generation_service),
) -> DatasetGenerationSubmission:
    with dataset_generation_errors_to_http():
        generation = generations.start(request)
    return DatasetGenerationSubmission(
        generation_id=generation.generation_id,
        status=generation.status,
        status_url=DATASET_GENERATION_STATUS_URL_TEMPLATE.format(
            generation_id=generation.generation_id
        ),
    )


@router.get("/generations/{generation_id}", response_model=DatasetGeneration)
def get_dataset_generation(
    generation_id: str,
    generations: DatasetGenerationService = Depends(get_dataset_generation_service),
) -> DatasetGeneration:
    with dataset_generation_errors_to_http():
        return generations.get(generation_id)


@router.post("/batch-delete", response_model=BatchDeleteResult)
def batch_delete_datasets(
    request: DatasetBatchDeleteRequest, datasets: DatasetService = Depends(get_dataset_service)
) -> BatchDeleteResult:
    batch = BatchDeletion()
    for dataset_id in request.dataset_ids:
        with batch.deleting(dataset_id), dataset_errors_to_http():
            datasets.delete_dataset(dataset_id)
    result = batch.result()
    logger.info(
        "datasets_batch_deleted",
        deleted=result.deleted,
        failed=[failure.id for failure in result.failures],
    )
    return result


@router.get("/{dataset_id}", response_model=Dataset)
def get_dataset(
    dataset_id: str, datasets: DatasetService = Depends(get_dataset_service)
) -> Dataset:
    with dataset_errors_to_http():
        return datasets.get_dataset(dataset_id)


@router.get("/{dataset_id}/export", response_model=DatasetFile)
def export_dataset(
    dataset_id: str, datasets: DatasetService = Depends(get_dataset_service)
) -> DatasetFile:
    with dataset_errors_to_http():
        return datasets.export_dataset(dataset_id)


@router.patch("/{dataset_id}", response_model=Dataset)
def update_dataset(
    dataset_id: str, patch: DatasetPatch, datasets: DatasetService = Depends(get_dataset_service)
) -> Dataset:
    with dataset_errors_to_http():
        return datasets.update_dataset(dataset_id, patch)


@router.delete("/{dataset_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_dataset(
    dataset_id: str, datasets: DatasetService = Depends(get_dataset_service)
) -> Response:
    with dataset_errors_to_http():
        datasets.delete_dataset(dataset_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/{dataset_id}/knowledge-bases", response_model=Dataset)
def assign_knowledge_bases(
    dataset_id: str,
    assignment: KnowledgeBaseAssignment,
    datasets: DatasetService = Depends(get_dataset_service),
) -> Dataset:
    with dataset_errors_to_http():
        return datasets.assign_knowledge_bases(dataset_id, assignment)


@router.post("/{dataset_id}/cases", status_code=status.HTTP_201_CREATED, response_model=DatasetCase)
def add_case(
    dataset_id: str,
    draft: DatasetCaseDraft,
    datasets: DatasetService = Depends(get_dataset_service),
) -> DatasetCase:
    with dataset_errors_to_http():
        return datasets.add_case(dataset_id, draft)


@router.patch("/{dataset_id}/cases/{case_id}", response_model=DatasetCase)
def update_case(
    dataset_id: str,
    case_id: str,
    patch: DatasetCasePatch,
    datasets: DatasetService = Depends(get_dataset_service),
) -> DatasetCase:
    with dataset_errors_to_http():
        return datasets.update_case(dataset_id, case_id, patch)


@router.delete("/{dataset_id}/cases/{case_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_case(
    dataset_id: str, case_id: str, datasets: DatasetService = Depends(get_dataset_service)
) -> Response:
    with dataset_errors_to_http():
        datasets.delete_case(dataset_id, case_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)

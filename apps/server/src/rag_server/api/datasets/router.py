from fastapi import APIRouter, Depends, Query, Response, status

from rag_server.api.datasets.dependencies import dataset_errors_to_http, get_dataset_service
from rag_server.application.datasets.schemas import (
    DatasetCaseDraft,
    DatasetCasePatch,
    DatasetDraft,
    DatasetPatch,
    KnowledgeBaseAssignment,
)
from rag_server.application.datasets.service import DatasetService
from rag_server.infrastructure.app_database.schemas import (
    MAXIMUM_DATASET_PAGE_SIZE,
    Dataset,
    DatasetCase,
    DatasetSummary,
    DatasetSummaryQuery,
)
from rag_server.infrastructure.datasets.schemas import DatasetFile

router = APIRouter(prefix="/datasets", tags=["datasets"])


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

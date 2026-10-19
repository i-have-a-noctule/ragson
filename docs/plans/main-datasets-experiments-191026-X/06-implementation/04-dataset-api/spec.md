# Dataset HTTP API Implementation

## Overview

Add the `/datasets` router. It exposes `DatasetService`: dataset CRUD, KB assignment, case CRUD, and JSON import/export. Routes validate, delegate and map domain errors to HTTP. They contain no business logic.

## Files to Modify/Create

`SRV = apps/server/src/rag_server`

- `SRV/api/datasets/__init__.py` (new, empty)
- `SRV/api/datasets/dependencies.py` (new): `get_dataset_service`, `dataset_errors_to_http`.
- `SRV/api/datasets/router.py` (new): `router = APIRouter(prefix="/datasets", tags=["datasets"])` with 11 routes.
- `SRV/main.py`: Add `from rag_server.api.datasets.router import router as datasets_router` and `app.include_router(datasets_router)` after `knowledge_base_router`. Module 05 removes `evaluation_router`.

## Implementation Guidelines

### `dependencies.py`

```python
from collections.abc import Generator
from contextlib import contextmanager

from fastapi import Depends, HTTPException, status

from rag_sdk.knowledge.errors import UnknownKnowledgeBaseError
from rag_server.application.datasets.errors import DatasetCaseLimitError
from rag_server.application.datasets.service import DatasetService
from rag_server.composition import get_app_database, get_settings
from rag_server.config import Settings
from rag_server.infrastructure.app_database.base import AppDatabase
from rag_server.infrastructure.app_database.errors import (
    AppDatabaseOperationError,
    UnknownDatasetCaseError,
    UnknownDatasetError,
)
from rag_server.logging_config import get_logger

NOT_FOUND_ERRORS = (UnknownDatasetError, UnknownDatasetCaseError)
CONFLICT_ERRORS = (DatasetCaseLimitError,)
UNPROCESSABLE_ERRORS = (UnknownKnowledgeBaseError,)
UNAVAILABLE_ERRORS = (AppDatabaseOperationError,)

logger = get_logger(__name__)


def get_dataset_service(
    app_database: AppDatabase = Depends(get_app_database),
    settings: Settings = Depends(get_settings),
) -> DatasetService:
    return DatasetService(
        store=app_database.datasets, knowledge_bases_directory=settings.knowledge_bases_directory
    )


@contextmanager
def dataset_errors_to_http() -> Generator[None, None, None]:
    try:
        yield
    except NOT_FOUND_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except CONFLICT_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except UNPROCESSABLE_ERRORS as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error
    except UNAVAILABLE_ERRORS as error:
        logger.error("dataset_store_unavailable", error=str(error))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error
```

Use the 422 constant name that `api/infrastructure/dependencies.py` already uses (`HTTP_422_UNPROCESSABLE_CONTENT`), so the code works with the installed Starlette.

### `router.py`

```python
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
def get_dataset(dataset_id: str, datasets: DatasetService = Depends(get_dataset_service)) -> Dataset:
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
def delete_dataset(dataset_id: str, datasets: DatasetService = Depends(get_dataset_service)) -> Response:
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
    dataset_id: str, draft: DatasetCaseDraft, datasets: DatasetService = Depends(get_dataset_service)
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
```

Route order matters for FastAPI path matching. Declare `POST /import` before any `POST /{dataset_id}` route. No such route exists, but keep `/import` above `/{dataset_id}` routes anyway, as written.

Use plain `def` for every route. The store calls block, so the FastAPI threadpool runs them (this is the existing convention, see `api/experiments/router.py::list_experiments`).

## Dependencies

- Module 03: `DatasetService`, the request DTOs and `DatasetCaseLimitError`.
- Module 01: the `UnknownDataset*` errors and the summary DTOs.
- Module 02: `DatasetFile`.
- Existing: `composition.get_app_database` and `composition.get_settings`.

## Integration Notes

- Module 05 imports `get_dataset_service` from here into `api/experiments/router.py`.
- Web module 07 calls exactly these paths through the `/api` proxy prefix (`WEB/lib/api.ts::API_BASE_PATH`).
- Tests: `install_app_overrides` already overrides `get_app_database`. `get_dataset_service` depends on it through `Depends`, so no new override is needed.

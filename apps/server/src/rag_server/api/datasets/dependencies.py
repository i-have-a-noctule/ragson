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

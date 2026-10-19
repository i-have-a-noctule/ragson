from collections.abc import Generator
from contextlib import contextmanager

from fastapi import Depends, HTTPException, status

from rag_server.api.dependencies import provider_selection_errors_to_http, resolve_providers_or_http
from rag_server.application.datasets.errors import (
    DatasetNotAssignedError,
    EmptyDatasetSelectionError,
    UnknownExperimentCasesError,
)
from rag_server.application.jobs.errors import UnreadableExperimentError
from rag_server.application.jobs.schemas import BatchExecution, ExperimentRequest
from rag_server.application.providers.resolution import ProviderSelectionResolver
from rag_server.application.providers.schemas import ResolvedProviders
from rag_server.composition import get_batch_execution, get_provider_selection_resolver
from rag_server.infrastructure.app_database.errors import (
    AppDatabaseOperationError,
    UnknownDatasetError,
    UnknownExperimentError,
)
from rag_server.logging_config import get_logger

BAD_REQUEST_ERRORS = (UnknownExperimentCasesError,)
NOT_FOUND_ERRORS = (UnknownDatasetError, UnknownExperimentError)
CONFLICT_ERRORS = (DatasetNotAssignedError, EmptyDatasetSelectionError)
GONE_ERRORS = (UnreadableExperimentError,)
UNAVAILABLE_ERRORS = (AppDatabaseOperationError,)

logger = get_logger(__name__)


def get_experiment_providers(
    request: ExperimentRequest,
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
) -> ResolvedProviders:
    return resolve_providers_or_http(request.providers, resolver)


def get_experiment_execution(
    providers: ResolvedProviders = Depends(get_experiment_providers),
) -> BatchExecution:
    with provider_selection_errors_to_http():
        return get_batch_execution(providers)


@contextmanager
def experiment_errors_to_http() -> Generator[None, None, None]:
    try:
        yield
    except BAD_REQUEST_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(error)) from error
    except NOT_FOUND_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except CONFLICT_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except GONE_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_410_GONE, detail=str(error)) from error
    except UNAVAILABLE_ERRORS as error:
        logger.error("experiment_store_unavailable", error=str(error))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error

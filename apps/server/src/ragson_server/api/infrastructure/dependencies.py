from collections.abc import Generator
from contextlib import contextmanager

from fastapi import HTTPException, status

from ragson_server.api.dependencies import SECRET_DECRYPTION_DETAIL
from ragson_server.application.infrastructure.errors import (
    ActiveInfrastructureConnectionError,
    DatabaseCopyInProgressError,
    InfrastructureKindMismatchError,
    InfrastructureUnavailableError,
    InfrastructureVersionNotSupportedError,
    MissingInfrastructureConnectionError,
)
from ragson_server.infrastructure.connections.errors import (
    ConnectionStoreError,
    InvalidConnectionConfigurationError,
    LockedConnectionError,
    ReadOnlyConnectionError,
    SecretDecryptionError,
    SecretsStorageUnavailableError,
    UnknownConnectionError,
    UnknownConnectionTypeError,
)
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

NOT_FOUND_ERRORS = (UnknownConnectionError,)
CONFLICT_ERRORS = (
    ReadOnlyConnectionError,
    ActiveInfrastructureConnectionError,
    LockedConnectionError,
    InfrastructureVersionNotSupportedError,
    SecretsStorageUnavailableError,
    DatabaseCopyInProgressError,
)
UNPROCESSABLE_ERRORS = (
    InvalidConnectionConfigurationError,
    UnknownConnectionTypeError,
    InfrastructureKindMismatchError,
)
UNAVAILABLE_ERRORS = (
    ConnectionStoreError,
    InfrastructureUnavailableError,
    MissingInfrastructureConnectionError,
)


@contextmanager
def infrastructure_errors_to_http() -> Generator[None, None, None]:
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
    except SecretDecryptionError as error:
        logger.error("infrastructure_secret_decryption_failed", error=str(error))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=SECRET_DECRYPTION_DETAIL
        ) from error
    except UNAVAILABLE_ERRORS as error:
        logger.error("infrastructure_store_failed", error=str(error))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error

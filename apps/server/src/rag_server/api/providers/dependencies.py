import hmac
from collections.abc import Callable, Coroutine, Generator
from contextlib import contextmanager

from fastapi import Depends, HTTPException, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from typing_extensions import override

from rag_sdk.core.errors import ModelUnavailableError
from rag_server.api.dependencies import SECRET_DECRYPTION_DETAIL
from rag_server.application.providers.errors import (
    CapabilityNotEnabledError,
    LiveModelListingError,
    LocalModelDownloadInProgressError,
    LocalModelInUseError,
    ModelNotFoundError,
)
from rag_server.composition import get_settings
from rag_server.config import Settings
from rag_server.infrastructure.connections.errors import (
    ConnectionStoreError,
    InvalidConnectionConfigurationError,
    ReadOnlyConnectionError,
    SecretDecryptionError,
    SecretsStorageUnavailableError,
    UnknownConnectionError,
    UnknownConnectionTypeError,
)
from rag_server.infrastructure.local_models.errors import (
    LocalModelInspectionError,
    LocalModelNotDownloadedError,
)
from rag_server.logging_config import get_logger

logger = get_logger(__name__)

ADMIN_TOKEN_NOT_CONFIGURED_DETAIL = "admin token not configured (set ADMIN_API_TOKEN)"
INVALID_ADMIN_TOKEN_DETAIL = "invalid admin token"
VALIDATION_ERROR_FIELDS_WITHOUT_INPUT = ("input", "ctx")
CONFLICT_ERRORS = (
    ReadOnlyConnectionError,
    SecretsStorageUnavailableError,
    LocalModelNotDownloadedError,
    ModelUnavailableError,
    LocalModelInUseError,
    LocalModelDownloadInProgressError,
)
UNPROCESSABLE_ERRORS = (
    InvalidConnectionConfigurationError,
    UnknownConnectionTypeError,
    CapabilityNotEnabledError,
    ModelNotFoundError,
)

bearer_scheme = HTTPBearer(auto_error=False)


def configured_admin_token(settings: Settings) -> str | None:
    if settings.admin_api_token is None:
        return None
    return settings.admin_api_token.get_secret_value() or None


def is_admin_token_configured(settings: Settings) -> bool:
    return configured_admin_token(settings) is not None


def require_admin_token(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    settings: Settings = Depends(get_settings),
) -> None:
    admin_token = configured_admin_token(settings)
    if admin_token is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=ADMIN_TOKEN_NOT_CONFIGURED_DETAIL,
        )
    expected_token = admin_token.encode("utf-8")
    provided_token = (credentials.credentials if credentials else "").encode("utf-8")
    if not hmac.compare_digest(provided_token, expected_token):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=INVALID_ADMIN_TOKEN_DETAIL,
            headers={"WWW-Authenticate": "Bearer"},
        )


@contextmanager
def provider_errors_to_http() -> Generator[None, None, None]:
    try:
        yield
    except UnknownConnectionError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except CONFLICT_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except UNPROCESSABLE_ERRORS as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error
    except (LocalModelInspectionError, LiveModelListingError) as error:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(error)) from error
    except SecretDecryptionError as error:
        logger.error("provider_secret_decryption_failed", error=str(error))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=SECRET_DECRYPTION_DETAIL
        ) from error
    except ConnectionStoreError as error:
        logger.error("provider_store_failed", error=str(error))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error


def _without_submitted_input(validation_error: RequestValidationError) -> RequestValidationError:
    sanitized_errors = [
        {
            error_field: error_value
            for error_field, error_value in error_details.items()
            if error_field not in VALIDATION_ERROR_FIELDS_WITHOUT_INPUT
        }
        for error_details in validation_error.errors()
    ]
    return RequestValidationError(sanitized_errors)


class InputRedactingRoute(APIRoute):
    @override
    def get_route_handler(self) -> Callable[[Request], Coroutine[object, object, Response]]:
        route_handler = super().get_route_handler()

        async def redacting_route_handler(request: Request) -> Response:
            try:
                return await route_handler(request)
            except RequestValidationError as validation_error:
                raise _without_submitted_input(validation_error) from None

        return redacting_route_handler

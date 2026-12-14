import hmac
from collections.abc import Iterator
from contextlib import contextmanager

from fastapi import Depends, HTTPException, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from ragson_server.api.auth.cookies import session_cookie, set_session_cookie
from ragson_server.api.auth.origin import is_same_origin_request
from ragson_server.application.auth.errors import (
    AdminNotSetUpError,
    CredentialPolicyError,
    InvalidCredentialsError,
    InvalidSetupTokenError,
    SessionRejectedError,
    SetupAlreadyCompletedError,
    WrongCurrentPasswordError,
)
from ragson_server.application.auth.schemas import AdminSession
from ragson_server.application.auth.service import AdminAuthService
from ragson_server.composition import get_admin_auth_service, get_settings
from ragson_server.config import Settings
from ragson_server.infrastructure.auth.errors import AdminAccountStoreError
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

ADMIN_TOKEN_ENCODING = "utf-8"
SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
NOT_SIGNED_IN_DETAIL = "sign in to continue"
INVALID_ADMIN_TOKEN_DETAIL = "invalid admin token"
CROSS_SITE_REQUEST_DETAIL = "cross-site request refused"
AUTH_STORE_UNAVAILABLE_DETAIL = "the admin account store is unavailable"
BEARER_CHALLENGE = {"WWW-Authenticate": "Bearer"}
CONFLICT_ERRORS = (SetupAlreadyCompletedError, AdminNotSetUpError)
FORBIDDEN_ERRORS = (InvalidSetupTokenError, WrongCurrentPasswordError)
UNAUTHORIZED_ERRORS = (InvalidCredentialsError, SessionRejectedError)

bearer_scheme = HTTPBearer(auto_error=False)


@contextmanager
def auth_errors_to_http() -> Iterator[None]:
    try:
        yield
    except CONFLICT_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except FORBIDDEN_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(error)) from error
    except UNAUTHORIZED_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(error)) from error
    except CredentialPolicyError as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error
    except AdminAccountStoreError as error:
        logger.error("admin_account_store_failed", operation=error.operation)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=AUTH_STORE_UNAVAILABLE_DETAIL
        ) from error


async def require_admin(
    request: Request,
    response: Response,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    settings: Settings = Depends(get_settings),
    auth: AdminAuthService = Depends(get_admin_auth_service),
) -> None:
    if credentials is not None:
        _require_admin_token(credentials.credentials, settings)
        return
    session = await _session_from_cookie(request, auth)
    if request.method not in SAFE_METHODS:
        _refuse_cross_site(request, settings)
    if session.needs_renewal:
        with auth_errors_to_http():
            set_session_cookie(response, request, auth.renew(session))


async def require_session(
    request: Request, auth: AdminAuthService = Depends(get_admin_auth_service)
) -> AdminSession:
    return await _session_from_cookie(request, auth)


def reject_cross_site(request: Request, settings: Settings = Depends(get_settings)) -> None:
    _refuse_cross_site(request, settings)


def _require_admin_token(provided_token: str, settings: Settings) -> None:
    configured_token = (
        settings.admin_api_token.get_secret_value() if settings.admin_api_token else ""
    )
    token_matches = bool(configured_token) and hmac.compare_digest(
        provided_token.encode(ADMIN_TOKEN_ENCODING), configured_token.encode(ADMIN_TOKEN_ENCODING)
    )
    if not token_matches:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=INVALID_ADMIN_TOKEN_DETAIL,
            headers=BEARER_CHALLENGE,
        )


async def _session_from_cookie(request: Request, auth: AdminAuthService) -> AdminSession:
    session_token = session_cookie(request)
    if session_token is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=NOT_SIGNED_IN_DETAIL)
    with auth_errors_to_http():
        return await auth.authenticate(session_token)


def _refuse_cross_site(request: Request, settings: Settings) -> None:
    if not is_same_origin_request(request, settings.trusted_origins):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=CROSS_SITE_REQUEST_DETAIL)

from datetime import UTC, datetime

from fastapi import Request, Response

from ragson_server.infrastructure.auth.schemas import IssuedSessionToken

SESSION_COOKIE_NAME = "ragson_session"
SESSION_COOKIE_PATH = "/"
SESSION_COOKIE_SAME_SITE = "lax"
SECURE_SCHEME = "https"


def set_session_cookie(response: Response, request: Request, issued: IssuedSessionToken) -> None:
    seconds_until_expiry = int((issued.expires_at - datetime.now(UTC)).total_seconds())
    response.set_cookie(
        SESSION_COOKIE_NAME,
        issued.token,
        max_age=max(seconds_until_expiry, 0) if issued.remember_device else None,
        expires=issued.expires_at if issued.remember_device else None,
        path=SESSION_COOKIE_PATH,
        secure=request.url.scheme == SECURE_SCHEME,
        httponly=True,
        samesite=SESSION_COOKIE_SAME_SITE,
    )


def clear_session_cookie(response: Response, request: Request) -> None:
    response.delete_cookie(
        SESSION_COOKIE_NAME,
        path=SESSION_COOKIE_PATH,
        secure=request.url.scheme == SECURE_SCHEME,
        httponly=True,
        samesite=SESSION_COOKIE_SAME_SITE,
    )


def session_cookie(request: Request) -> str | None:
    return request.cookies.get(SESSION_COOKIE_NAME) or None

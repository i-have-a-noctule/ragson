import re

from fastapi import status
from fastapi.responses import JSONResponse
from starlette.datastructures import Headers
from starlette.types import ASGIApp, Receive, Scope, Send

from ragson_server.composition import get_settings, overridden_provider

DRAFT_UPLOAD_PATH = re.compile(r"^/knowledge-bases/(?:[^/]+/draft|file-pages)/?$")
MULTIPART_OVERHEAD_BYTES = 1024 * 1024
LENGTH_REQUIRED_DETAIL = "uploads must declare their Content-Length"


def _is_draft_upload(scope: Scope) -> bool:
    return (
        scope["type"] == "http"
        and scope["method"] == "POST"
        and DRAFT_UPLOAD_PATH.match(scope["path"]) is not None
    )


def _upload_rejection(content_length: str | None, max_body_bytes: int) -> JSONResponse | None:
    if content_length is None or not content_length.isdigit():
        return JSONResponse(
            status_code=status.HTTP_411_LENGTH_REQUIRED, content={"detail": LENGTH_REQUIRED_DETAIL}
        )
    if int(content_length) > max_body_bytes:
        return JSONResponse(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            content={
                "detail": f"upload exceeds the total upload size limit: "
                f"{content_length} > {max_body_bytes} bytes"
            },
        )
    return None


class DraftUploadSizeLimitMiddleware:
    """Rejects oversized draft uploads before FastAPI spools the multipart body to disk."""

    def __init__(self, app: ASGIApp) -> None:
        self._app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if not _is_draft_upload(scope):
            await self._app(scope, receive, send)
            return
        settings = overridden_provider(scope["app"], get_settings)()
        rejection = _upload_rejection(
            Headers(scope=scope).get("content-length"),
            settings.upload_max_total_bytes + MULTIPART_OVERHEAD_BYTES,
        )
        if rejection is not None:
            await rejection(scope, receive, send)
            return
        await self._app(scope, receive, send)

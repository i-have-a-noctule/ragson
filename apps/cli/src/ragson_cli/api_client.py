from collections.abc import Mapping, Sequence
from types import TracebackType
from typing import Self

import httpx
from pydantic import JsonValue, SecretStr, TypeAdapter, ValidationError

from ragson_cli.errors import (
    BackendUnreachableError,
    MissingAdminTokenError,
    RagsonApiError,
    UnexpectedResponseError,
)
from ragson_cli.schemas import QueryValue, UploadFile
from ragson_cli.settings import AgentSettings

JSON_VALUE = TypeAdapter[JsonValue](JsonValue)
FormValue = str | Sequence[str]
JsonBody = Mapping[str, object] | Sequence[object] | None

# Uvicorn closes a connection after 5 idle seconds, which is also the limit of httpx. A request sent
# at that moment fails, so the client drops the connection first.
IDLE_CONNECTION_LIMITS = httpx.Limits(
    max_connections=100, max_keepalive_connections=20, keepalive_expiry=2.0
)


class RagsonApi:
    def __init__(
        self,
        *,
        api_url: str,
        admin_api_token: SecretStr | None,
        timeout_seconds: float,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        headers = (
            {"Authorization": f"Bearer {admin_api_token.get_secret_value()}"}
            if admin_api_token is not None
            else {}
        )
        self._client = httpx.AsyncClient(
            base_url=api_url,
            headers=headers,
            timeout=timeout_seconds,
            limits=IDLE_CONNECTION_LIMITS,
            transport=transport,
        )

    @classmethod
    def from_settings(
        cls, settings: AgentSettings, *, transport: httpx.AsyncBaseTransport | None = None
    ) -> Self:
        if settings.admin_api_token is None:
            raise MissingAdminTokenError
        return cls(
            api_url=settings.api_url,
            admin_api_token=settings.admin_api_token,
            timeout_seconds=settings.request_timeout_seconds,
            transport=transport,
        )

    @classmethod
    def without_token(
        cls, settings: AgentSettings, *, transport: httpx.AsyncBaseTransport | None = None
    ) -> Self:
        return cls(
            api_url=settings.api_url,
            admin_api_token=None,
            timeout_seconds=settings.request_timeout_seconds,
            transport=transport,
        )

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(
        self,
        exception_type: type[BaseException] | None,
        exception: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        await self.aclose()

    async def aclose(self) -> None:
        await self._client.aclose()

    async def get(self, path: str, *, params: Mapping[str, QueryValue] | None = None) -> JsonValue:
        return await self._send("GET", path, params=params)

    async def post(
        self,
        path: str,
        *,
        json: JsonBody = None,
        params: Mapping[str, QueryValue] | None = None,
    ) -> JsonValue:
        return await self._send("POST", path, json=json, params=params)

    async def put(self, path: str, *, json: JsonBody = None) -> JsonValue:
        return await self._send("PUT", path, json=json)

    async def patch(self, path: str, *, json: JsonBody = None) -> JsonValue:
        return await self._send("PATCH", path, json=json)

    async def delete(
        self, path: str, *, params: Mapping[str, QueryValue] | None = None
    ) -> JsonValue:
        return await self._send("DELETE", path, params=params)

    async def get_text(self, path: str) -> str:
        response = await self._exchange(self._client.build_request("GET", path))
        return response.text

    async def upload(
        self,
        path: str,
        *,
        files: Sequence[UploadFile],
        form: Mapping[str, FormValue] | None = None,
    ) -> JsonValue:
        request = self._client.build_request(
            "POST",
            path,
            files=[
                (upload.field_name, (upload.file_name, upload.content, upload.content_type))
                for upload in files
            ],
            data=dict(form or {}),
        )
        return _json_of(await self._exchange(request), path)

    async def _send(
        self,
        method: str,
        path: str,
        *,
        json: JsonBody = None,
        params: Mapping[str, QueryValue] | None = None,
    ) -> JsonValue:
        request = self._client.build_request(method, path, json=json, params=_query_params(params))
        return _json_of(await self._exchange(request), path)

    async def _exchange(self, request: httpx.Request) -> httpx.Response:
        try:
            response = await self._client.send(request)
        except httpx.TransportError as error:
            raise BackendUnreachableError(api_url=str(self._client.base_url)) from error
        if response.is_error:
            raise RagsonApiError(status_code=response.status_code, detail=_detail_of(response))
        return response


def _query_params(params: Mapping[str, QueryValue] | None) -> dict[str, str | list[str]]:
    query: dict[str, str | list[str]] = {}
    for name, query_value in (params or {}).items():
        if query_value is None:
            continue
        if isinstance(query_value, bool):
            query[name] = "true" if query_value else "false"
        elif isinstance(query_value, str | int | float):
            query[name] = str(query_value)
        else:
            query[name] = list(query_value)
    return query


def _json_of(response: httpx.Response, path: str) -> JsonValue:
    if not response.content:
        return None
    try:
        return JSON_VALUE.validate_json(response.content)
    except ValidationError as error:
        raise UnexpectedResponseError(path=path) from error


def _detail_of(response: httpx.Response) -> str:
    try:
        body = JSON_VALUE.validate_json(response.content)
    except ValidationError:
        return response.text or response.reason_phrase
    detail = body.get("detail") if isinstance(body, dict) else None
    if isinstance(detail, str):
        return detail
    if isinstance(detail, list):
        return "; ".join(_validation_issue(issue) for issue in detail)
    return response.text or response.reason_phrase


def _validation_issue(issue: JsonValue) -> str:
    if not isinstance(issue, dict):
        return str(issue)
    location = issue.get("loc")
    message = issue.get("msg")
    place = (
        ".".join(str(part) for part in location if part != "body")
        if isinstance(location, list)
        else ""
    )
    return f"{place}: {message}" if place else str(message)

import asyncio
import random
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass, field
from http import HTTPStatus
from time import monotonic

import httpx

from ragson_sdk.conversion.errors import (
    DocumentParseFailedError,
    DocumentParserAuthenticationError,
    DocumentParserQuotaError,
    DocumentParserRateLimitError,
    DocumentParserRequestError,
    DocumentParserTimeoutError,
)
from ragson_sdk.core.backoff import response_wait_seconds
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.redaction import redact_secrets
from ragson_sdk.core.schemas import JsonObject

AUTHENTICATION_FAILURES = frozenset({HTTPStatus.UNAUTHORIZED, HTTPStatus.FORBIDDEN})
REFUSED_FILE_STATUSES = frozenset(
    {
        HTTPStatus.BAD_REQUEST,
        HTTPStatus.REQUEST_ENTITY_TOO_LARGE,
        HTTPStatus.UNSUPPORTED_MEDIA_TYPE,
        HTTPStatus.UNPROCESSABLE_ENTITY,
    }
)
REQUEST_TIMEOUT_SECONDS = 300.0
JOB_TIMEOUT_SECONDS = 3600.0
FIRST_POLL_SECONDS = 1.0
SLOWEST_POLL_SECONDS = 10.0
POLL_SLOWDOWN = 1.5
MAXIMUM_ERROR_CHARACTERS = 500


@dataclass(frozen=True, slots=True)
class ParserCall:
    # A path of the parser, or a whole URL that the parser itself returned.
    path: str
    parameters: Mapping[str, str] | None = None
    headers: Mapping[str, str] = field(default_factory=dict[str, str])
    json: JsonObject | None = None
    content: bytes | None = None
    form: Mapping[str, str] | None = None
    files: Mapping[str, tuple[str, bytes]] | None = None


class DocumentParserApi:
    """The HTTP calls of one document parser, with its errors worded for the user."""

    def __init__(
        self,
        *,
        http_client: httpx.AsyncClient,
        parser: str,
        base_url: str,
        headers: dict[str, str],
        call_attempts: CallAttempts,
    ) -> None:
        self._http_client = http_client
        self._parser = parser
        self._base_url = base_url.rstrip("/")
        self._headers = headers
        self._call_attempts = call_attempts

    async def submit(self, call: ParserCall, *, file_name: str) -> httpx.Response:
        """A paid call: it is sent again only after a 429, because then no work was started."""
        return await self._answered("POST", call, file_name=file_name, retries_lost_answers=False)

    async def read(self, call: ParserCall, *, file_name: str | None = None) -> httpx.Response:
        return await self._answered("GET", call, file_name=file_name, retries_lost_answers=True)

    async def finished_job[JobT](
        self, poll: Callable[[], Awaitable[JobT | None]], *, file_name: str
    ) -> JobT:
        """Polls until the job ends; `poll` answers None while it runs."""
        deadline = monotonic() + JOB_TIMEOUT_SECONDS
        wait_seconds = FIRST_POLL_SECONDS
        while (job := await poll()) is None:
            if monotonic() > deadline:
                raise DocumentParserTimeoutError(
                    parser=self._parser, cause=f"{file_name} was not ready after one hour"
                )
            await asyncio.sleep(wait_seconds)
            wait_seconds = min(wait_seconds * POLL_SLOWDOWN, SLOWEST_POLL_SECONDS)
        return job

    async def _answered(
        self,
        method: str,
        call: ParserCall,
        *,
        file_name: str | None,
        retries_lost_answers: bool,
    ) -> httpx.Response:
        jitter = random.Random()
        attempts = self._call_attempts.current()
        for attempt in range(1, attempts + 1):
            is_last_attempt = attempt == attempts
            try:
                response = await self._send(method, call)
            except httpx.HTTPError as error:
                if is_last_attempt or not retries_lost_answers:
                    raise self._connection_error(error) from error
                await asyncio.sleep(FIRST_POLL_SECONDS)
                continue
            is_rate_limited = response.status_code == HTTPStatus.TOO_MANY_REQUESTS
            can_retry = is_rate_limited or (response.is_server_error and retries_lost_answers)
            if response.is_success or is_last_attempt or not can_retry:
                return self._ensure_success(response, file_name)
            await asyncio.sleep(
                response_wait_seconds(
                    status_code=response.status_code,
                    headers=response.headers,
                    attempt=attempt,
                    jitter=jitter,
                )
            )
        raise AssertionError("a call has at least one attempt")

    async def _send(self, method: str, call: ParserCall) -> httpx.Response:
        is_whole_url = call.path.startswith(f"{self._base_url}/")
        return await self._http_client.request(
            method,
            call.path if is_whole_url else f"{self._base_url}{call.path}",
            params=call.parameters,
            json=call.json,
            content=call.content,
            data=call.form,
            files=call.files,
            headers={**self._headers, **call.headers},
            timeout=REQUEST_TIMEOUT_SECONDS,
        )

    def _connection_error(
        self, error: httpx.HTTPError
    ) -> DocumentParserTimeoutError | DocumentParserRequestError:
        cause = self._redacted(str(error) or type(error).__name__)
        if isinstance(error, httpx.TimeoutException):
            return DocumentParserTimeoutError(parser=self._parser, cause=cause)
        return DocumentParserRequestError(parser=self._parser, cause=cause)

    def _ensure_success(self, response: httpx.Response, file_name: str | None) -> httpx.Response:
        if response.is_success:
            return response
        status = response.status_code
        cause = f"HTTP {status}: {self._redacted(response.text)[:MAXIMUM_ERROR_CHARACTERS]}"
        if status in AUTHENTICATION_FAILURES:
            raise DocumentParserAuthenticationError(parser=self._parser, cause=cause)
        if status == HTTPStatus.TOO_MANY_REQUESTS:
            raise DocumentParserRateLimitError(parser=self._parser, cause=cause)
        if status == HTTPStatus.PAYMENT_REQUIRED:
            raise DocumentParserQuotaError(parser=self._parser, cause=cause)
        if status in REFUSED_FILE_STATUSES and file_name is not None:
            raise DocumentParseFailedError(file_name=file_name, parser=self._parser, reason=cause)
        raise DocumentParserRequestError(parser=self._parser, cause=cause)

    def _redacted(self, message: str) -> str:
        return redact_secrets(message, list(self._headers.values()))

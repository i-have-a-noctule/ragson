from functools import partial
from http import HTTPStatus
from typing import override

import httpx

from ragson_sdk.conversion.base import RemoteDocumentConverter
from ragson_sdk.conversion.errors import DocumentParseFailedError
from ragson_sdk.conversion.results import parsed_document
from ragson_sdk.conversion.schemas import (
    ConversionRequest,
    ConversionResult,
    DocumentConverterName,
)
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.integrations.docling_serve.schemas import DoclingResult, DoclingTask
from ragson_sdk.integrations.document_parser_http.api import DocumentParserApi, ParserCall
from ragson_sdk.tracing.base import TracingRuntime

PARSER_LABEL = "Docling"
RUNNING_STATUSES = frozenset({"pending", "started"})
# A partial success misses pages. The parse is kept for every later index, so it must be whole.
READ_STATUSES = frozenset({"success"})
FINISHED_STATUSES = READ_STATUSES | {"partial_success"}
IMAGE_PLACEHOLDER = "<!-- image -->"
# Only a server with an API key answers it with 401; a free server answers 404.
UNKNOWN_TASK_PATH = "/v1/status/poll/connection-check"


class DoclingServeConverter(RemoteDocumentConverter):
    name = DocumentConverterName.DOCLING

    def __init__(
        self,
        *,
        http_client: httpx.AsyncClient,
        base_url: str,
        api_key: str | None,
        ocr_engine: str,
        call_attempts: CallAttempts,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._ocr_engine = ocr_engine
        self._api = DocumentParserApi(
            http_client=http_client,
            parser=PARSER_LABEL,
            base_url=base_url,
            headers={"X-Api-Key": api_key} if api_key else {},
            call_attempts=call_attempts,
        )

    @override
    async def check(self) -> None:
        await self._api.read(ParserCall(path="/health"))
        await self._api.read(
            ParserCall(path=UNKNOWN_TASK_PATH), accepted_status=HTTPStatus.NOT_FOUND
        )

    @override
    async def _convert(self, request: ConversionRequest) -> ConversionResult:
        document = request.document
        content = await run_blocking(BlockingPool.FILES_AND_CPU, document.path.read_bytes)
        submitted = await self._api.submit(
            ParserCall(
                path="/v1/convert/file/async",
                files={"files": (document.file_name, content)},
                form={"to_formats": "md", "do_ocr": "true", "ocr_preset": self._ocr_engine},
            ),
            file_name=document.file_name,
        )
        task = self._api.decoded(DoclingTask, submitted)
        finished = await self._api.finished_job(
            partial(self._finished_task, task.task_id), file_name=document.file_name
        )
        if finished.task_status not in FINISHED_STATUSES:
            raise self._failure(document.file_name, finished.error_message)
        answer = await self._api.read(ParserCall(path=f"/v1/result/{task.task_id}"))
        result = self._api.decoded(DoclingResult, answer)
        if result.status not in READ_STATUSES:
            raise self._failure(
                document.file_name, "; ".join(error.error_message for error in result.errors)
            )
        markdown = (result.document.md_content or "").replace(IMAGE_PLACEHOLDER, "")
        return await run_blocking(
            BlockingPool.FILES_AND_CPU, parsed_document, document, self.name, markdown
        )

    async def _finished_task(self, task_id: str) -> DoclingTask | None:
        answer = await self._api.read(ParserCall(path=f"/v1/status/poll/{task_id}"))
        task = self._api.decoded(DoclingTask, answer)
        return None if task.task_status in RUNNING_STATUSES else task

    def _failure(self, file_name: str, reason: str | None) -> DocumentParseFailedError:
        return DocumentParseFailedError(
            file_name=file_name,
            parser=PARSER_LABEL,
            reason=reason or "the conversion failed with no message",
        )

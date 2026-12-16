from functools import partial
from operator import attrgetter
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
from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.integrations.document_parser_http.api import DocumentParserApi, ParserCall
from ragson_sdk.integrations.llamaparse.schemas import (
    ParsedMarkdown,
    ParseJob,
    ParseJobAnswer,
    UploadedFile,
)
from ragson_sdk.integrations.markdownify.vendor_markdown import plain_markdown
from ragson_sdk.tracing.base import TracingRuntime

PARSER_LABEL = "LlamaParse"
LLAMA_CLOUD_API_BASE = "https://api.cloud.llamaindex.ai"
FILES_PATH = "/api/v1/beta/files"
PARSE_PATH = "/api/v2/parse"
PARSER_VERSION = "latest"
FINISHED_STATUS = "COMPLETED"
STOPPED_STATUSES = frozenset({"FAILED", "CANCELLED"})
PAGE_BREAK = "\n\n"


class LlamaParseConverter(RemoteDocumentConverter):
    name = DocumentConverterName.LLAMAPARSE

    def __init__(
        self,
        *,
        http_client: httpx.AsyncClient,
        api_key: str,
        tier: str,
        call_attempts: CallAttempts,
        base_url: str = LLAMA_CLOUD_API_BASE,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._tier = tier
        self._api = DocumentParserApi(
            http_client=http_client,
            parser=PARSER_LABEL,
            base_url=base_url,
            headers={"Authorization": f"Bearer {api_key}"},
            call_attempts=call_attempts,
        )

    @override
    async def check(self) -> None:
        await self._api.read(ParserCall(path=FILES_PATH, parameters={"page_size": "1"}))

    @override
    async def _convert(self, request: ConversionRequest) -> ConversionResult:
        document = request.document
        content = await run_blocking(BlockingPool.FILES_AND_CPU, document.path.read_bytes)
        upload = self._api.decoded(
            UploadedFile,
            await self._api.submit(
                ParserCall(
                    path=FILES_PATH,
                    files={"file": (document.file_name, content)},
                    form={"purpose": "parse"},
                ),
                file_name=document.file_name,
            ),
        )
        job = self._api.decoded(
            ParseJob,
            await self._api.submit(
                ParserCall(
                    path=PARSE_PATH,
                    json={"file_id": upload.id, "tier": self._tier, "version": PARSER_VERSION},
                ),
                file_name=document.file_name,
            ),
        )
        markdown = await self._api.finished_job(
            partial(self._finished_markdown, job.id, document.file_name),
            file_name=document.file_name,
        )
        pages = sorted(markdown.pages, key=attrgetter("page_number"))
        return await run_blocking(
            BlockingPool.FILES_AND_CPU,
            parsed_document,
            document,
            self.name,
            plain_markdown(PAGE_BREAK.join(page.markdown for page in pages)),
            pages=len(pages),
            usage=ModelUsage(calls=1),
        )

    async def _finished_markdown(self, job_id: str, file_name: str) -> ParsedMarkdown | None:
        answer = self._api.decoded(
            ParseJobAnswer,
            await self._api.read(
                ParserCall(path=f"{PARSE_PATH}/{job_id}", parameters={"expand": "markdown"})
            ),
        )
        if answer.job.status in STOPPED_STATUSES:
            raise self._failure(file_name, answer.job.error_message or answer.job.status)
        if answer.job.status != FINISHED_STATUS:
            return None
        markdown = answer.markdown or ParsedMarkdown()
        failed_page = next((page for page in markdown.pages if not page.success), None)
        if failed_page is not None:
            raise self._failure(file_name, f"page {failed_page.page_number}: {failed_page.error}")
        return markdown

    def _failure(self, file_name: str, reason: str) -> DocumentParseFailedError:
        return DocumentParseFailedError(file_name=file_name, parser=PARSER_LABEL, reason=reason)

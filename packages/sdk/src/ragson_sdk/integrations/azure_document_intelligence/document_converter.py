from functools import partial
from typing import override

import httpx

from ragson_sdk.conversion.base import RemoteDocumentConverter
from ragson_sdk.conversion.errors import DocumentParseFailedError, DocumentParserRequestError
from ragson_sdk.conversion.results import parsed_document
from ragson_sdk.conversion.schemas import (
    ConversionRequest,
    ConversionResult,
    DocumentConverterName,
)
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.integrations.azure_document_intelligence.schemas import (
    AnalyzeOperation,
    AnalyzeResult,
)
from ragson_sdk.integrations.document_parser_http.api import DocumentParserApi, ParserCall
from ragson_sdk.integrations.markdownify.vendor_markdown import plain_markdown
from ragson_sdk.tracing.base import TracingRuntime

PARSER_LABEL = "Azure Document Intelligence"
API_VERSION = "2024-11-30"
OPERATION_HEADER = "Operation-Location"
RUNNING_STATUSES = frozenset({"notStarted", "running"})
FINISHED_STATUS = "succeeded"


class AzureDocumentIntelligenceConverter(RemoteDocumentConverter):
    name = DocumentConverterName.AZURE_DOCUMENT_INTELLIGENCE

    def __init__(
        self,
        *,
        http_client: httpx.AsyncClient,
        endpoint: str,
        api_key: str,
        model: str,
        call_attempts: CallAttempts,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._model = model
        self._api = DocumentParserApi(
            http_client=http_client,
            parser=PARSER_LABEL,
            base_url=endpoint,
            headers={"Ocp-Apim-Subscription-Key": api_key},
            call_attempts=call_attempts,
        )

    @override
    async def check(self) -> None:
        await self._api.read(
            ParserCall(path="/documentintelligence/info", parameters={"api-version": API_VERSION})
        )

    @override
    async def _convert(self, request: ConversionRequest) -> ConversionResult:
        document = request.document
        content = await run_blocking(BlockingPool.FILES_AND_CPU, document.path.read_bytes)
        accepted = await self._api.submit(
            ParserCall(
                path=f"/documentintelligence/documentModels/{self._model}:analyze",
                parameters={"api-version": API_VERSION, "outputContentFormat": "markdown"},
                headers={"Content-Type": "application/octet-stream"},
                content=content,
            ),
            file_name=document.file_name,
        )
        operation_url = accepted.headers.get(OPERATION_HEADER)
        if not operation_url:
            raise DocumentParserRequestError(
                parser=PARSER_LABEL, cause=f"the answer has no {OPERATION_HEADER}"
            )
        result = await self._api.finished_job(
            partial(self._finished_result, operation_url, document.file_name),
            file_name=document.file_name,
        )
        return await run_blocking(
            BlockingPool.FILES_AND_CPU,
            parsed_document,
            document,
            self.name,
            plain_markdown(result.content),
            pages=len(result.pages),
            usage=ModelUsage(calls=1),
        )

    async def _finished_result(self, operation_url: str, file_name: str) -> AnalyzeResult | None:
        operation = self._api.decoded(
            AnalyzeOperation, await self._api.read(ParserCall(path=operation_url))
        )
        if operation.status in RUNNING_STATUSES:
            return None
        if operation.status != FINISHED_STATUS or operation.result is None:
            raise DocumentParseFailedError(
                file_name=file_name,
                parser=PARSER_LABEL,
                reason=operation.error.message if operation.error else operation.status,
            )
        return operation.result

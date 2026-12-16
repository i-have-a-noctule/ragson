from base64 import b64encode
from mimetypes import guess_type
from operator import attrgetter
from typing import override

import httpx

from ragson_sdk.conversion.base import RemoteDocumentConverter
from ragson_sdk.conversion.results import parsed_document
from ragson_sdk.conversion.schemas import (
    ConversionRequest,
    ConversionResult,
    DocumentConverterName,
    DocumentFormat,
    SourceDocument,
)
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.schemas import JsonObject, ModelUsage
from ragson_sdk.integrations.document_parser_http.api import DocumentParserApi, ParserCall
from ragson_sdk.integrations.markdownify.vendor_markdown import plain_markdown
from ragson_sdk.integrations.mistral_ocr.schemas import MistralOcrResult
from ragson_sdk.tracing.base import TracingRuntime

PARSER_LABEL = "Mistral OCR"
MISTRAL_API_BASE = "https://api.mistral.ai/v1"
PAGE_BREAK = "\n\n"


def _document_payload(document: SourceDocument) -> JsonObject:
    media_type = guess_type(document.file_name)[0] or "application/octet-stream"
    encoded = b64encode(document.path.read_bytes()).decode()
    kind = "image_url" if document.format is DocumentFormat.IMAGE else "document_url"
    return {"type": kind, kind: f"data:{media_type};base64,{encoded}"}


class MistralOcrConverter(RemoteDocumentConverter):
    name = DocumentConverterName.MISTRAL_OCR

    def __init__(
        self,
        *,
        http_client: httpx.AsyncClient,
        api_key: str,
        model: str,
        call_attempts: CallAttempts,
        base_url: str = MISTRAL_API_BASE,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._model = model
        self._api = DocumentParserApi(
            http_client=http_client,
            parser=PARSER_LABEL,
            base_url=base_url,
            headers={"Authorization": f"Bearer {api_key}"},
            call_attempts=call_attempts,
        )

    @override
    async def check(self) -> None:
        await self._api.read(ParserCall(path="/models"))

    @override
    async def _convert(self, request: ConversionRequest) -> ConversionResult:
        document = request.document
        payload = await run_blocking(BlockingPool.FILES_AND_CPU, _document_payload, document)
        # Without `table_format` the tables stay inside the Markdown of their page.
        answer = await self._api.submit(
            ParserCall(path="/ocr", json={"model": self._model, "document": payload}),
            file_name=document.file_name,
        )
        result = self._api.decoded(MistralOcrResult, answer)
        pages = sorted(result.pages, key=attrgetter("index"))
        return await run_blocking(
            BlockingPool.FILES_AND_CPU,
            parsed_document,
            document,
            self.name,
            plain_markdown(PAGE_BREAK.join(page.markdown for page in pages)),
            pages=result.usage_info.pages_processed if result.usage_info else len(pages),
            usage=ModelUsage(calls=1),
        )

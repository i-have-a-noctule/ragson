"""The document parsers of a server or a vendor, over real HTTP.

Catches:
- a parse with a missing page that reaches the index as a complete document
- a paid parse that is sent again after an error of the vendor
- a file that fails for every parser because the key or the credit is the real problem
- pages that return in another order
"""

from collections.abc import AsyncIterator, Callable
from pathlib import Path

import httpx
import pytest
from pydantic import JsonValue

from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.errors import (
    DocumentParseFailedError,
    DocumentParserAuthenticationError,
    DocumentParserQuotaError,
    DocumentParserRequestError,
)
from ragson_sdk.conversion.schemas import ConversionRequest, DocumentFormat, SourceDocument
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.integrations.azure_document_intelligence.document_converter import (
    AzureDocumentIntelligenceConverter,
)
from ragson_sdk.integrations.docling_serve.document_converter import DoclingServeConverter
from ragson_sdk.integrations.llamaparse.document_converter import LlamaParseConverter
from ragson_sdk.integrations.mistral_ocr.document_converter import MistralOcrConverter
from ragson_testkit.wiremock import Lane

API_KEY = "parser-secret"
TWO_ATTEMPTS = CallAttempts.fixed(2)
ParserOn = Callable[[str, httpx.AsyncClient], DocumentConverter]

DOCLING_SUBMIT = "convert/file/async"
DOCLING_STATUS = "status/poll/task-1"
LLAMAPARSE_JOB = "parse/job-1"
AZURE_SUBMIT = "documentModels/prebuilt-layout:analyze"
AZURE_OPERATION = "operations/1"


def docling(root_url: str, http_client: httpx.AsyncClient) -> DocumentConverter:
    return DoclingServeConverter(
        http_client=http_client,
        base_url=root_url,
        api_key=API_KEY,
        ocr_engine="auto",
        call_attempts=TWO_ATTEMPTS,
    )


def llamaparse(root_url: str, http_client: httpx.AsyncClient) -> DocumentConverter:
    return LlamaParseConverter(
        http_client=http_client,
        base_url=root_url,
        api_key=API_KEY,
        tier="cost_effective",
        call_attempts=TWO_ATTEMPTS,
    )


def azure(root_url: str, http_client: httpx.AsyncClient) -> DocumentConverter:
    return AzureDocumentIntelligenceConverter(
        http_client=http_client,
        endpoint=root_url,
        api_key=API_KEY,
        model="prebuilt-layout",
        call_attempts=TWO_ATTEMPTS,
    )


def mistral_ocr(root_url: str, http_client: httpx.AsyncClient) -> DocumentConverter:
    return MistralOcrConverter(
        http_client=http_client,
        base_url=f"{root_url}/v1",
        api_key=API_KEY,
        model="mistral-ocr-latest",
        call_attempts=TWO_ATTEMPTS,
    )


every_parser = pytest.mark.parametrize("parser_on", [docling, llamaparse, azure, mistral_ocr])
every_submit = pytest.mark.parametrize(
    ("parser_on", "submit_route"),
    [
        (docling, DOCLING_SUBMIT),
        (llamaparse, "parse"),
        (azure, AZURE_SUBMIT),
        (mistral_ocr, "ocr"),
    ],
)


@pytest.fixture
async def http_client() -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient() as client:
        yield client


@pytest.fixture
def scan(tmp_path: Path) -> ConversionRequest:
    path = tmp_path / "scan.pdf"
    path.write_bytes(b"%PDF-1.7 a scan of the refund policy")
    return ConversionRequest(
        document=SourceDocument(
            file_name="scan.pdf",
            path=path,
            format=DocumentFormat.PDF,
            sha256="0" * 64,
            size_bytes=path.stat().st_size,
        )
    )


@every_parser
async def test_a_scan_becomes_markdown_with_its_title(
    lane: Lane, http_client: httpx.AsyncClient, scan: ConversionRequest, parser_on: ParserOn
):
    result = await parser_on(lane.root_url(), http_client).convert(scan)

    assert result.status == "converted"
    assert result.title == "Refund policy"
    assert "Refunds take five days." in result.markdown


@pytest.mark.parametrize(
    ("parser_on", "status_route", "pending"),
    [
        (docling, DOCLING_STATUS, {"task_id": "task-1", "task_status": "started"}),
        (llamaparse, LLAMAPARSE_JOB, {"job": {"id": "job-1", "status": "RUNNING"}}),
        (azure, AZURE_OPERATION, {"status": "running"}),
    ],
)
async def test_a_parse_that_is_not_ready_is_read_again(
    lane: Lane,
    http_client: httpx.AsyncClient,
    scan: ConversionRequest,
    parser_on: ParserOn,
    status_route: str,
    pending: JsonValue,
):
    lane.answer_next(status_route, pending)

    result = await parser_on(lane.root_url(), http_client).convert(scan)

    assert "Refunds take five days." in result.markdown


@pytest.mark.parametrize(
    ("parser_on", "result_route", "incomplete", "reason"),
    [
        pytest.param(
            docling,
            "result/task-1",
            {
                "document": {"md_content": "# Page 1"},
                "status": "partial_success",
                "errors": [{"error_message": "page 2 is unreadable"}],
            },
            "page 2 is unreadable",
            id="docling",
        ),
        pytest.param(
            llamaparse,
            LLAMAPARSE_JOB,
            {
                "job": {"id": "job-1", "status": "COMPLETED"},
                "markdown": {
                    "pages": [
                        {"page_number": 1, "markdown": "# Page 1", "success": True},
                        {"page_number": 2, "success": False, "error": "too dark"},
                    ]
                },
            },
            "page 2: too dark",
            id="llamaparse",
        ),
        pytest.param(
            azure,
            AZURE_OPERATION,
            {"status": "failed", "error": {"code": "Bad", "message": "the file is corrupt"}},
            "the file is corrupt",
            id="azure",
        ),
    ],
)
async def test_a_parse_with_a_missing_page_fails_and_gives_the_reason(
    lane: Lane,
    http_client: httpx.AsyncClient,
    scan: ConversionRequest,
    parser_on: ParserOn,
    result_route: str,
    incomplete: JsonValue,
    reason: str,
):
    lane.answer_next(result_route, incomplete)

    with pytest.raises(DocumentParseFailedError, match=reason):
        await parser_on(lane.root_url(), http_client).convert(scan)


async def test_pages_join_in_their_own_order(
    lane: Lane, http_client: httpx.AsyncClient, scan: ConversionRequest
):
    lane.answer_next(
        "ocr",
        {
            "pages": [
                {"index": 1, "markdown": "Second page"},
                {"index": 0, "markdown": "First page"},
            ]
        },
    )

    result = await mistral_ocr(lane.root_url(), http_client).convert(scan)

    assert result.markdown == "First page\n\nSecond page\n"
    assert result.pages == 2


@every_submit
async def test_a_paid_parse_is_not_sent_again_after_a_server_error(
    lane: Lane,
    http_client: httpx.AsyncClient,
    scan: ConversionRequest,
    parser_on: ParserOn,
    submit_route: str,
):
    lane.fail_once(submit_route, status=500)

    with pytest.raises(DocumentParserRequestError):
        await parser_on(lane.root_url(), http_client).convert(scan)

    assert len(lane.requests_to(submit_route)) == 1


@every_submit
async def test_a_rate_limited_parse_is_sent_again(
    lane: Lane,
    http_client: httpx.AsyncClient,
    scan: ConversionRequest,
    parser_on: ParserOn,
    submit_route: str,
):
    lane.fail_once(submit_route, status=429)

    result = await parser_on(lane.root_url(), http_client).convert(scan)

    assert result.status == "converted"


@every_submit
async def test_a_vendor_with_no_credit_left_is_not_a_problem_of_the_file(
    lane: Lane,
    http_client: httpx.AsyncClient,
    scan: ConversionRequest,
    parser_on: ParserOn,
    submit_route: str,
):
    lane.fail_once(submit_route, status=402)

    with pytest.raises(DocumentParserQuotaError):
        await parser_on(lane.root_url(), http_client).convert(scan)


@every_parser
async def test_a_rejected_key_is_an_authentication_error_that_hides_the_key(
    lane: Lane, http_client: httpx.AsyncClient, scan: ConversionRequest, parser_on: ParserOn
):
    with pytest.raises(DocumentParserAuthenticationError) as raised:
        await parser_on(lane.root_url("unauthorized"), http_client).convert(scan)

    assert API_KEY not in str(raised.value)

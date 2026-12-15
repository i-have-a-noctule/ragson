import json
from collections.abc import Callable

import httpx
import pytest

from ragson_sdk.conversion.errors import DocumentParseFailedError, DocumentParserAuthenticationError
from ragson_sdk.conversion.schemas import ConversionRequest, ConversionResult
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.integrations.azure_document_intelligence.document_converter import (
    AzureDocumentIntelligenceConverter,
)
from ragson_sdk.integrations.llamaparse.document_converter import LlamaParseConverter
from ragson_sdk.integrations.markdownify.vendor_markdown import plain_markdown
from ragson_sdk.integrations.mistral_ocr.document_converter import MistralOcrConverter
from ragson_sdk.testing.conversion import blank_pdf, source_document

ENDPOINT = "https://res.cognitiveservices.azure.com"
HTML_TABLE = (
    "<table><tr><th>Region</th><th>Revenue</th></tr><tr><td>West</td><td>1430</td></tr></table>"
)
MARKDOWN_TABLE = "| Region | Revenue |\n| --- | --- |\n| West | 1430 |"
Respond = Callable[[httpx.Request], httpx.Response]


@pytest.fixture(autouse=True)
def no_waiting(monkeypatch):
    monkeypatch.setattr(
        "ragson_sdk.integrations.document_parser_http.api.FIRST_POLL_SECONDS", 0.001
    )


def client(respond: Respond) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(respond))


def mistral(respond: Respond) -> MistralOcrConverter:
    return MistralOcrConverter(
        http_client=client(respond),
        api_key="key",
        model="mistral-ocr-latest",
        call_attempts=CallAttempts.fixed(1),
    )


def llamaparse(respond: Respond) -> LlamaParseConverter:
    return LlamaParseConverter(
        http_client=client(respond),
        api_key="key",
        tier="agentic",
        call_attempts=CallAttempts.fixed(1),
    )


def azure(respond: Respond) -> AzureDocumentIntelligenceConverter:
    return AzureDocumentIntelligenceConverter(
        http_client=client(respond),
        endpoint=ENDPOINT,
        api_key="key",
        model="prebuilt-layout",
        call_attempts=CallAttempts.fixed(1),
    )


async def convert_scan(converter, tmp_path) -> ConversionResult:
    document = source_document(tmp_path, "scan.pdf", blank_pdf(pages=2))
    return await converter.convert(ConversionRequest(document=document))


async def test_mistral_joins_its_pages_in_order(tmp_path):
    sent: list[dict] = []

    def respond(request: httpx.Request) -> httpx.Response:
        sent.append(json.loads(request.read()))
        pages = [
            {"index": 1, "markdown": "Second ![img-0.jpeg](img-0.jpeg)", "images": []},
            {"index": 0, "markdown": "# First"},
        ]
        return httpx.Response(200, json={"pages": pages, "usage_info": {"pages_processed": 2}})

    conversion = await convert_scan(mistral(respond), tmp_path)

    assert conversion.markdown == "# First\n\nSecond\n"
    assert conversion.pages == 2
    assert sent[0]["document"]["document_url"].startswith("data:application/pdf;base64,")


def llama_cloud(job: dict[str, object], pages: list[dict[str, object]]) -> Respond:
    polls: list[str] = []

    def respond(request: httpx.Request) -> httpx.Response:
        match (request.method, request.url.path):
            case ("POST", "/api/v1/beta/files"):
                return httpx.Response(200, json={"id": "dfl-1", "name": "scan.pdf"})
            case ("POST", "/api/v2/parse"):
                assert json.loads(request.read()) == {
                    "file_id": "dfl-1",
                    "tier": "agentic",
                    "version": "latest",
                }
                return httpx.Response(200, json={"id": "pjb-1", "status": "PENDING"})
            case _:
                polls.append(request.url.query.decode())
                if len(polls) == 1:
                    return httpx.Response(200, json={"job": {"id": "pjb-1", "status": "RUNNING"}})
                return httpx.Response(200, json={"job": job, "markdown": {"pages": pages}})

    return respond


async def test_llamaparse_uploads_parses_and_polls(tmp_path):
    respond = llama_cloud(
        {"id": "pjb-1", "status": "COMPLETED"},
        [{"page_number": 1, "markdown": f"# Report\n\n{HTML_TABLE}", "success": True}],
    )

    conversion = await convert_scan(llamaparse(respond), tmp_path)

    assert conversion.title == "Report"
    assert MARKDOWN_TABLE in conversion.markdown


@pytest.mark.parametrize(
    ("job", "pages", "reason"),
    [
        ({"status": "FAILED", "error_message": "out of credits"}, [], "out of credits"),
        (
            {"status": "COMPLETED"},
            [{"page_number": 2, "success": False, "error": "unreadable"}],
            "page 2: unreadable",
        ),
    ],
)
async def test_a_failed_llamaparse_job_gives_its_message(tmp_path, job, pages, reason):
    with pytest.raises(DocumentParseFailedError, match=reason):
        await convert_scan(llamaparse(llama_cloud({"id": "pjb-1", **job}, pages)), tmp_path)


def azure_server(operation: dict[str, object]) -> Respond:
    # The operation URL can spell the host in another case.
    operation_url = f"{ENDPOINT.upper().replace('HTTPS', 'https')}/operations/1?api-version=x"

    def respond(request: httpx.Request) -> httpx.Response:
        if request.method == "POST":
            assert request.url.params["outputContentFormat"] == "markdown"
            return httpx.Response(202, headers={"Operation-Location": operation_url})
        return httpx.Response(200, json=operation)

    return respond


async def test_azure_tables_become_markdown_tables(tmp_path):
    figure = "<figure>\nA chart\n</figure>"
    content = f'<!-- PageHeader="Acme" -->\n# Report\n\n{HTML_TABLE}\n{figure}\n'
    operation = {
        "status": "succeeded",
        "analyzeResult": {"content": content, "pages": [{"pageNumber": 1}, {"pageNumber": 2}]},
    }

    conversion = await convert_scan(azure(azure_server(operation)), tmp_path)

    assert MARKDOWN_TABLE in conversion.markdown
    assert "<" not in conversion.markdown
    assert [block.kind for block in conversion.blocks] == ["heading", "table", "paragraph"]
    assert conversion.pages == 2


async def test_a_failed_azure_analysis_gives_its_message(tmp_path):
    operation = {"status": "failed", "error": {"code": "Invalid", "message": "corrupt file"}}

    with pytest.raises(DocumentParseFailedError, match="corrupt file"):
        await convert_scan(azure(azure_server(operation)), tmp_path)


@pytest.mark.parametrize("build", [mistral, llamaparse, azure])
async def test_the_connection_check_reads_no_document(build):
    methods: list[str] = []

    def accept(request: httpx.Request) -> httpx.Response:
        methods.append(request.method)
        return httpx.Response(200, json={})

    await build(accept).check()
    with pytest.raises(DocumentParserAuthenticationError):
        await build(lambda _: httpx.Response(401, json={"detail": "Invalid API Key"})).check()

    assert methods == ["GET"]


def test_a_table_without_header_cells_keeps_its_first_row_as_header():
    html = "<table><tr><td>a</td><td>b</td></tr><tr><td>1</td><td>2</td></tr></table>"

    assert plain_markdown(html) == "| a | b |\n| --- | --- |\n| 1 | 2 |\n"

import httpx
import pytest

from ragson_sdk.conversion.errors import DocumentParseFailedError, DocumentParserAuthenticationError
from ragson_sdk.conversion.schemas import ConversionRequest, ConversionStatus
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.integrations.docling_serve.document_converter import DoclingServeConverter
from ragson_sdk.testing.conversion import source_document

FINISHED = {"task_id": "t1", "task_type": "convert", "task_status": "success"}
TABLE = "| Region | Revenue |\n| --- | --- |\n| West | 1430 |\n"
MARKDOWN = f"## Sales report\n\n<!-- image -->\n\n{TABLE}"


class DoclingServer:
    """Answers like docling-serve 1.43."""

    def __init__(self, *, task: dict[str, object], result: dict[str, object] | None = None) -> None:
        self._task = task
        self._result = result
        self.submitted_body = b""
        self.poll_count = 0

    def respond(self, request: httpx.Request) -> httpx.Response:
        match request.url.path:
            case "/health":
                return httpx.Response(200, json={"status": "ok"})
            case "/v1/convert/file/async":
                self.submitted_body = request.read()
                return httpx.Response(200, json={**FINISHED, "task_status": "pending"})
            case "/v1/status/poll/t1":
                self.poll_count += 1
                running = {**FINISHED, "task_status": "started"}
                return httpx.Response(200, json=running if self.poll_count == 1 else self._task)
            case "/v1/result/t1":
                return httpx.Response(200, json=self._result)
            case _:
                return httpx.Response(404, json={"detail": "Task not found."})


def converter_for(respond) -> DoclingServeConverter:
    return DoclingServeConverter(
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(respond)),
        base_url="http://docling.test",
        api_key="key",
        ocr_engine="rapidocr",
        call_attempts=CallAttempts.fixed(1),
    )


@pytest.fixture(autouse=True)
def no_waiting(monkeypatch):
    monkeypatch.setattr(
        "ragson_sdk.integrations.document_parser_http.api.FIRST_POLL_SECONDS", 0.001
    )


async def test_a_scan_becomes_markdown_with_its_table_and_title(tmp_path):
    server = DoclingServer(
        task=FINISHED, result={"document": {"md_content": MARKDOWN}, "status": "success"}
    )

    conversion = await converter_for(server.respond).convert(
        ConversionRequest(document=source_document(tmp_path, "scan.pdf", b"%PDF"))
    )

    assert conversion.status is ConversionStatus.CONVERTED
    assert conversion.title == "Sales report"
    assert [block.kind for block in conversion.blocks] == ["heading", "table"]
    assert b"rapidocr" in server.submitted_body
    assert server.poll_count == 2


async def test_a_failed_task_gives_its_message(tmp_path):
    server = DoclingServer(
        task={**FINISHED, "task_status": "failure", "error_message": "the file is damaged"}
    )

    with pytest.raises(DocumentParseFailedError, match=r"scan\.pdf: the file is damaged"):
        await converter_for(server.respond).convert(
            ConversionRequest(document=source_document(tmp_path, "scan.pdf", b"%PDF"))
        )


async def test_the_check_accepts_a_good_key_and_refuses_a_wrong_one():
    server = DoclingServer(task=FINISHED)

    def refuse_key(request: httpx.Request) -> httpx.Response:
        is_open_route = request.url.path == "/health"
        return httpx.Response(200 if is_open_route else 401, json={})

    await converter_for(server.respond).check()
    with pytest.raises(DocumentParserAuthenticationError):
        await converter_for(refuse_key).check()


async def test_a_parse_that_misses_pages_is_refused(tmp_path):
    server = DoclingServer(
        task={**FINISHED, "task_status": "partial_success"},
        result={
            "document": {"md_content": MARKDOWN},
            "status": "partial_success",
            "errors": [{"error_message": "page 2 failed"}],
        },
    )

    with pytest.raises(DocumentParseFailedError, match="page 2 failed"):
        await converter_for(server.respond).convert(
            ConversionRequest(document=source_document(tmp_path, "scan.pdf", b"%PDF"))
        )

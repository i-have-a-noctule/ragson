from collections.abc import Callable

import httpx
import pytest

from ragson_sdk.conversion.errors import (
    DocumentParseFailedError,
    DocumentParserAuthenticationError,
    DocumentParserQuotaError,
    DocumentParserRateLimitError,
    DocumentParserRequestError,
    DocumentParserTimeoutError,
)
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.integrations.document_parser_http.api import DocumentParserApi, ParserCall

API_KEY = "secret-key"


class RecordingServer:
    def __init__(self, *answers: httpx.Response | httpx.HTTPError) -> None:
        self._answers = list(answers)
        self.requests: list[httpx.Request] = []

    def respond(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        answer = self._answers.pop(0)
        if isinstance(answer, httpx.HTTPError):
            raise answer
        return answer


def api_for(respond: Callable[[httpx.Request], httpx.Response]) -> DocumentParserApi:
    return DocumentParserApi(
        http_client=httpx.AsyncClient(transport=httpx.MockTransport(respond)),
        parser="Parser",
        base_url="https://parser.test/",
        headers={"Authorization": f"Bearer {API_KEY}"},
        call_attempts=CallAttempts.fixed(3),
    )


@pytest.fixture(autouse=True)
def no_waiting(monkeypatch):
    async def skip_wait(_seconds: float) -> None:
        return None

    monkeypatch.setattr("ragson_sdk.integrations.document_parser_http.api.asyncio.sleep", skip_wait)


async def test_a_paid_submit_is_not_sent_again_after_a_lost_answer():
    server = RecordingServer(httpx.ReadTimeout("lost"), httpx.Response(200))

    with pytest.raises(DocumentParserTimeoutError):
        await api_for(server.respond).submit(ParserCall(path="/parse"), file_name="a.pdf")

    assert len(server.requests) == 1


async def test_a_paid_submit_is_not_sent_again_after_a_server_error():
    server = RecordingServer(httpx.Response(502), httpx.Response(200))

    with pytest.raises(DocumentParserRequestError, match="502"):
        await api_for(server.respond).submit(ParserCall(path="/parse"), file_name="a.pdf")

    assert len(server.requests) == 1


async def test_a_rejected_submit_is_sent_again():
    server = RecordingServer(httpx.Response(429), httpx.Response(200, json={"id": "job"}))

    response = await api_for(server.respond).submit(ParserCall(path="/parse"), file_name="a.pdf")

    assert response.json() == {"id": "job"}
    assert len(server.requests) == 2


async def test_a_poll_is_sent_again_after_any_passing_failure():
    server = RecordingServer(
        httpx.ConnectError("refused"), httpx.Response(503), httpx.Response(200, json={})
    )

    await api_for(server.respond).read(ParserCall(path="/jobs/1"))

    assert len(server.requests) == 3


@pytest.mark.parametrize(
    ("status", "error_type"),
    [
        (401, DocumentParserAuthenticationError),
        (402, DocumentParserQuotaError),
        (422, DocumentParseFailedError),
        (429, DocumentParserRateLimitError),
        (404, DocumentParserRequestError),
    ],
)
async def test_each_failure_names_its_cause_and_hides_the_key(status, error_type):
    answers = [httpx.Response(status, text=f"refused Bearer {API_KEY}") for _ in range(3)]

    with pytest.raises(error_type) as raised:
        await api_for(RecordingServer(*answers).respond).submit(
            ParserCall(path="/parse"), file_name="a.pdf"
        )

    assert str(status) in str(raised.value)
    assert API_KEY not in str(raised.value)


async def test_a_url_that_the_parser_returned_is_used_as_it_is():
    server = RecordingServer(httpx.Response(200))

    await api_for(server.respond).read(ParserCall(path="https://parser.test/results/1?v=2"))

    assert str(server.requests[0].url) == "https://parser.test/results/1?v=2"

import pytest

from ragson_sdk.conversion.converters.vision import VisionDocumentConverter
from ragson_sdk.conversion.errors import DocumentParseFailedError
from ragson_sdk.conversion.schemas import (
    ConversionLimitation,
    ConversionRequest,
    ConversionStatus,
)
from ragson_sdk.integrations.litellm.language_model import to_sdk_message
from ragson_sdk.integrations.pypdfium2.pdf_pages import PdfiumPages
from ragson_sdk.language_models.schemas import (
    ChatMessage,
    CompletionRequest,
    CompletionResult,
    ImagePart,
)
from ragson_sdk.testing.conversion import blank_pdf, source_document
from ragson_sdk.tracing.payloads import messages_payload


class PageReader:
    """A language model that answers one text for each page."""

    def __init__(self, *answers: CompletionResult) -> None:
        self._answers = answers
        self.requests: list[CompletionRequest] = []

    async def complete(self, request: CompletionRequest) -> CompletionResult:
        self.requests.append(request)
        text = request.messages[1].content or ""
        return self._answers[int(text.split()[1]) - 1]


def converter_with(reader: PageReader) -> VisionDocumentConverter:
    return VisionDocumentConverter(
        language_model=reader,  # pyright: ignore[reportArgumentType]
        pdf_pages=PdfiumPages(),
    )


async def test_each_page_is_read_and_joined_in_order(tmp_path):
    reader = PageReader(
        CompletionResult(content="# Report"),
        CompletionResult(content="EMPTY_PAGE"),
        CompletionResult(content="Figure: sales rise from 10 to 30."),
    )

    conversion = await converter_with(reader).convert(
        ConversionRequest(document=source_document(tmp_path, "scan.pdf", blank_pdf(pages=3)))
    )

    assert conversion.markdown == "# Report\n\nFigure: sales rise from 10 to 30."
    assert (conversion.title, conversion.pages) == ("Report", 3)
    assert all(request.messages[1].images for request in reader.requests)


async def test_a_page_that_does_not_fit_fails_its_file(tmp_path):
    reader = PageReader(CompletionResult(content="half a pa", finish_reason="length"))

    with pytest.raises(DocumentParseFailedError, match="page 1"):
        await converter_with(reader).convert(
            ConversionRequest(document=source_document(tmp_path, "photo.png", b"pixels"))
        )


async def test_an_image_type_that_models_do_not_read_is_skipped_without_a_call(tmp_path):
    reader = PageReader()

    conversion = await converter_with(reader).convert(
        ConversionRequest(document=source_document(tmp_path, "photo.tiff", b"pixels"))
    )

    assert conversion.status is ConversionStatus.SKIPPED
    assert conversion.limitation is ConversionLimitation.IMAGE_TYPE_UNSUPPORTED
    assert reader.requests == []


def test_a_message_without_images_keeps_its_payload():
    assert to_sdk_message(ChatMessage.user("hello")) == {"role": "user", "content": "hello"}


def test_an_image_is_sent_as_a_data_uri_and_traced_by_its_size():
    message = ChatMessage(
        role="user", content="read", images=(ImagePart(media_type="image/png", data=b"abc"),)
    )

    assert to_sdk_message(message)["content"] == [
        {"type": "text", "text": "read"},
        {"type": "image_url", "image_url": {"url": "data:image/png;base64,YWJj"}},
    ]
    assert messages_payload([message]) == [
        {"role": "user", "content": "read", "images": [{"media_type": "image/png", "bytes": 3}]}
    ]

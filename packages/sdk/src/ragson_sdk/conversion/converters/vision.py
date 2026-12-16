from collections.abc import Mapping
from functools import partial
from pathlib import PurePath
from typing import override

from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.errors import DocumentParseFailedError
from ragson_sdk.conversion.page_counting import PdfPages
from ragson_sdk.conversion.prompts import (
    EMPTY_PAGE_ANSWER,
    PageTranscriptionPrompt,
    PageTranscriptionRequest,
)
from ragson_sdk.conversion.results import parsed_document, skipped_conversion
from ragson_sdk.conversion.schemas import (
    ConversionLimitation,
    ConversionRequest,
    ConversionResult,
    DocumentConverterName,
    DocumentFormat,
    SourceDocument,
)
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.fan_out import fan_out
from ragson_sdk.core.schemas import summed_usage
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.language_models.schemas import (
    ChatMessage,
    CompletionResult,
    ImageMediaType,
    ImagePart,
)
from ragson_sdk.tracing.base import TracingRuntime

PARSER_LABEL = "The vision model"
PAGE_BREAK = "\n\n"
TRUNCATED_FINISH_REASON = "length"
TRANSCRIPTION_TEMPERATURE = 0.0
IMAGE_MEDIA_TYPES: Mapping[str, ImageMediaType] = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
}


class VisionDocumentConverter(DocumentConverter):
    """One language model call for each page, with the page as an image."""

    name = DocumentConverterName.VISION

    def __init__(
        self,
        *,
        language_model: LanguageModel,
        pdf_pages: PdfPages,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._language_model = language_model
        self._pdf_pages = pdf_pages
        self._prompt = PageTranscriptionPrompt()

    @override
    async def _convert(self, request: ConversionRequest) -> ConversionResult:
        document = request.document
        content = await run_blocking(BlockingPool.FILES_AND_CPU, document.path.read_bytes)
        if document.format is DocumentFormat.PDF:
            page_count = await self._pdf_pages.count(content)
            answers = await fan_out(
                [
                    partial(self._transcribed_pdf_page, document, content, page_index, page_count)
                    for page_index in range(page_count)
                ]
            )
        else:
            media_type = IMAGE_MEDIA_TYPES.get(PurePath(document.file_name).suffix.lower())
            if media_type is None:
                return skipped_conversion(
                    document, self.name, ConversionLimitation.IMAGE_TYPE_UNSUPPORTED
                )
            image = ImagePart(media_type=media_type, data=content)
            answers = [await self._transcribed(document, image, page_number=1, page_count=1)]
        markdown = PAGE_BREAK.join(
            answer.text.strip() for answer in answers if answer.text.strip() != EMPTY_PAGE_ANSWER
        )
        return await run_blocking(
            BlockingPool.FILES_AND_CPU,
            parsed_document,
            document,
            self.name,
            markdown,
            pages=len(answers),
            usage=summed_usage(answer.usage for answer in answers),
        )

    async def _transcribed_pdf_page(
        self, document: SourceDocument, content: bytes, page_index: int, page_count: int
    ) -> CompletionResult:
        image = ImagePart(
            media_type="image/png", data=await self._pdf_pages.png_image(content, page_index)
        )
        return await self._transcribed(
            document, image, page_number=page_index + 1, page_count=page_count
        )

    async def _transcribed(
        self, document: SourceDocument, image: ImagePart, *, page_number: int, page_count: int
    ) -> CompletionResult:
        text_request = self._prompt.completion_request(
            PageTranscriptionRequest(
                file_name=document.file_name, page_number=page_number, page_count=page_count
            ),
            temperature=TRANSCRIPTION_TEMPERATURE,
        )
        instruction, data = text_request.messages
        page_message = ChatMessage(role="user", content=data.content, images=(image,))
        answer = await self._language_model.complete(
            text_request.model_copy(update={"messages": (instruction, page_message)})
        )
        if answer.finish_reason == TRUNCATED_FINISH_REASON:
            raise DocumentParseFailedError(
                file_name=document.file_name,
                parser=PARSER_LABEL,
                reason=f"the text of page {page_number} is longer than the model can write",
            )
        return answer

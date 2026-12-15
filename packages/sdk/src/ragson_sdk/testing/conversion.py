from typing import override

from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.results import converted_from_markdown
from ragson_sdk.conversion.schemas import (
    ConversionRequest,
    ConversionResult,
    DocumentConverterName,
)


class FakeDocumentConverter(DocumentConverter):
    """Answers with the text given for a file name, else with a sentence that names the file."""

    name = DocumentConverterName.ROUTING

    def __init__(
        self,
        *,
        markdown_by_file_name: dict[str, str] | None = None,
        error_by_file_name: dict[str, Exception] | None = None,
    ) -> None:
        super().__init__()
        self._markdown_by_file_name = markdown_by_file_name or {}
        self._error_by_file_name = error_by_file_name or {}
        self.converted: list[str] = []

    @override
    async def _convert(self, request: ConversionRequest) -> ConversionResult:
        file_name = request.document.file_name
        if file_name in self._error_by_file_name:
            raise self._error_by_file_name[file_name]
        self.converted.append(file_name)
        markdown = self._markdown_by_file_name.get(file_name, f"Parsed text of {file_name}.")
        return converted_from_markdown(request.document, self.name, markdown, pages=1)

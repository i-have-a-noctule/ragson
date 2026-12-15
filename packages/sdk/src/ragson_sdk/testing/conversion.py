from hashlib import sha256
from pathlib import Path
from typing import override

from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.formats import detect_document_format
from ragson_sdk.conversion.results import converted_from_markdown
from ragson_sdk.conversion.schemas import (
    ConversionRequest,
    ConversionResult,
    DocumentConverterName,
    SourceDocument,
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


def blank_pdf(*, pages: int) -> bytes:
    """The smallest PDF with this number of pages and no text, like a scan."""
    page_references = " ".join(f"{number} 0 R" for number in range(3, 3 + pages))
    objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        f"<< /Type /Pages /Kids [{page_references}] /Count {pages} >>",
        *["<< /Type /Page /Parent 2 0 R /MediaBox [0 0 144 72] >>"] * pages,
    ]
    body = "%PDF-1.4\n"
    offsets: list[int] = []
    for number, pdf_object in enumerate(objects, start=1):
        offsets.append(len(body))
        body += f"{number} 0 obj\n{pdf_object}\nendobj\n"
    entries = "".join(f"{offset:010d} 00000 n \n" for offset in offsets)
    size = len(objects) + 1
    return (
        f"{body}xref\n0 {size}\n0000000000 65535 f \n{entries}"
        f"trailer\n<< /Size {size} /Root 1 0 R >>\nstartxref\n{len(body)}\n%%EOF\n"
    ).encode()


def source_document(folder: Path, file_name: str, content: bytes) -> SourceDocument:
    path = folder / file_name
    path.write_bytes(content)
    return SourceDocument(
        file_name=file_name,
        path=path,
        format=detect_document_format(file_name),
        sha256=sha256(content).hexdigest(),
        size_bytes=len(content),
    )

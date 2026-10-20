# SDK Conversion Family Implementation

## Overview

The `rag_sdk.conversion` family converts one stored file into a `ConversionResult`. The result carries typed blocks and the full Markdown text. A routing converter picks the implementation by `DocumentFormat`. All conversion is offline and deterministic.

## Files to Modify/Create

- `S/conversion/__init__.py` (new, empty)
- `S/conversion/schemas.py` (new): `DocumentFormat`, `DocumentConverterName`, `SourceDocument`, `BlockKind`, `TableData`, `DocumentBlock`, `ConversionStatus`, `ConversionLimitation`, `ConversionRequest`, `ConversionResult`, all exactly as in `03-design.md`. Also `LIMITATION_MESSAGES: Mapping[ConversionLimitation, str]`.
- `S/conversion/errors.py` (new): `DocumentConversionError(RagSdkError)` and `UnsupportedDocumentFormatError(DocumentConversionError)` (kw-only `file_name`).
- `S/conversion/formats.py` (new): `EXTENSION_FORMATS: Mapping[str, DocumentFormat]` and `detect_document_format(file_name: str) -> DocumentFormat`. It raises `UnsupportedDocumentFormatError`.
- `S/conversion/base.py` (new): the `DocumentConverter(Component)` ABC.
- `S/conversion/markdown_blocks.py` (new): `blocks_from_markdown(markdown: str) -> tuple[DocumentBlock, ...]` and `first_heading_title(blocks) -> str | None`.
- `S/conversion/converters/__init__.py`, `converters/passthrough.py` (`PassthroughConverter`), `converters/image_notice.py` (`ImageNoticeConverter`), `converters/routing.py` (`RoutingDocumentConverter`) (new).
- `S/integrations/anydoc/__init__.py` and `S/integrations/anydoc/document_converter.py` (new): `AnydocDocumentConverter`.
- `S/integrations/markdownify/__init__.py` and `S/integrations/markdownify/html_converter.py` (new): `MarkdownifyHtmlConverter`.
- `S/testing/conversion.py` (new): `FakeDocumentConverter(results_by_file_name)`.

## Implementation Guidelines

Base (orientative; mirrors `S/knowledge/base.py`):

```python
class DocumentConverter(Component):
    family: ClassVar[str] = "conversion"
    name: ClassVar[DocumentConverterName]

    @final
    def convert(self, request: ConversionRequest) -> ConversionResult:
        span = SpanRequest(name=self.span_name("convert"),
                           metadata={"component": self.name, "format": request.document.format})
        with self._tracing.span(span) as observation:
            result = self._convert(request)
            observation.update(ObservationUpdate(metadata={"status": result.status, "blocks": len(result.blocks)}))
            return result

    @abstractmethod
    def _convert(self, request: ConversionRequest) -> ConversionResult: ...
```

Extension map (lowercase, without the dot):
- pdf → PDF
- doc/docm → DOC, docx → DOCX, odt → ODT, rtf → RTF, epub → EPUB
- ppt/pps/pot → PPT, pptx/pptm/ppsx/ppsm → PPTX, odp → ODP
- xls/xlsb → XLS, xlsx/xlsm → XLSX, ods → ODS, csv → CSV
- html/htm → HTML
- md/markdown → MARKDOWN, txt → TEXT
- png/jpg/jpeg/gif/webp/tif/tiff/bmp → IMAGE

`LIMITATION_MESSAGES` (fixed text, also written to `log.md`):
- `IMAGE_TEXT_EXTRACTION_UNSUPPORTED`: "Images are not processed yet: text extraction from images (OCR) is not supported."
- `SCANNED_PDF_NEEDS_OCR`: "This PDF has no text layer (scanned). Scanned PDFs are not processed yet: OCR is not supported."

`markdown_blocks.blocks_from_markdown` uses `MarkdownIt("commonmark").enable("table")` and walks the top-level tokens:
- `heading_open` → `heading`, with `level = int(tag[1])` and the inline text
- `paragraph_open` → `paragraph`
- `bullet_list_open` / `ordered_list_open` → `list` (`ordered=True` for ordered), whose `text` is the source slice from `token.map`
- `table_open` → `table` with `TableData` built from `th` and `td` inline contents, and `text` is the source slice
- `fence` / `code_block` → `code`
- `blockquote_open` → `quote`
- `hr` → `rule`

Use `token.map` line ranges to slice the original Markdown for `text`, which keeps the formatting verbatim. Never re-render.

`AnydocDocumentConverter` (in `S/integrations/anydoc/`, with the pyright suppression header as in lettucedetect):

```python
ANYDOC_FORMATS: Mapping[DocumentFormat, str] = {DocumentFormat.PDF: "pdf", DocumentFormat.DOCX: "docx", ...}

@override
def _convert(self, request):
    document = request.document
    try:
        data = document.path.read_bytes()
        markdown = anydoc.to_markdown_bytes(data, ANYDOC_FORMATS[document.format], ocr="reject")
    except anydoc.NeedsOcrError:
        return ConversionResult(document=document, status=ConversionStatus.SKIPPED,
                                limitation=ConversionLimitation.SCANNED_PDF_NEEDS_OCR, converter=self.name)
    except anydoc.EncryptedError:
        return _failed(document, "file is encrypted")
    except anydoc.ConvertError as error:   # Malformed / ResourceLimit / MissingPart / Unsupported
        return _failed(document, str(error))
    blocks = blocks_from_markdown(markdown)
    return ConversionResult(document=document, status=ConversionStatus.CONVERTED,
                            title=first_heading_title(blocks), blocks=blocks, markdown=markdown,
                            converter=self.name)
```

Decision: use `to_markdown_bytes` plus `blocks_from_markdown` for **every** anydoc format, not `to_document`. That gives one code path, and PDF has no `to_document` anyway. Passing `"csv"` explicitly is required, because CSV bytes carry no signature. `OSError` on read is a server-storage bug, so let it propagate.

`MarkdownifyHtmlConverter`:
- Decode the bytes with `charset_normalizer.from_bytes(data).best()`, falling back to utf-8 with `errors="replace"`. `charset-normalizer` is already transitive; import it only inside the integration.
- Convert with `markdownify(html, heading_style="ATX", bullets="-", strip=["script", "style"])`, then run `blocks_from_markdown`.
- The title is `<title>` when it is present (BeautifulSoup), otherwise the first heading.

`PassthroughConverter`:
- MARKDOWN: strip any YAML frontmatter with `frontmatter.loads(text).content` before parsing, so an uploaded OKF file does not inject foreign fields.
- TEXT: blocks are paragraphs split on blank lines, with no headings.

`ImageNoticeConverter` returns `SKIPPED` with `IMAGE_TEXT_EXTRACTION_UNSUPPORTED` and never reads the file.

`RoutingDocumentConverter(*, converters_by_format: Mapping[DocumentFormat, DocumentConverter], tracing=None)` delegates `_convert` to the converter registered for `request.document.format`. A missing entry raises `UnsupportedDocumentFormatError`. Its `name` is `ROUTING`. The server builds it (see module 06), so the SDK family never imports the integrations.

## Dependencies

- Module 01 (the extras and `markdown-it-py`).
- `rag_sdk.core.component.Component`, `rag_sdk.core.schemas.FrozenModel`, `rag_sdk.tracing.schemas`.

## Integration Notes

- The composer (module 03) consumes `ConversionResult.blocks` and `title`, and it composes only `status == CONVERTED`.
- The server stores `ConversionResult.markdown` at `draft/converted/<file stem>.md` and maps `status`, `limitation` and `error` into `DraftFileOutcome`. `limitation_message = LIMITATION_MESSAGES[limitation]`.
- `detect_document_format` is called at upload time, so unsupported extensions fail fast with 415.

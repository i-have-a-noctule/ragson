from collections.abc import Mapping
from types import MappingProxyType

from ragson_sdk.conversion.formats import TABULAR_FORMATS
from ragson_sdk.conversion.schemas import DocumentFormat
from ragson_sdk.ingestion.index_options import DocumentParserName
from ragson_server.infrastructure.catalogs.schemas import DocumentParserSpec, ProviderType

# The paid parsers read only files with fixed pages, so their page count is always exact.
PAGED_FORMATS = frozenset({DocumentFormat.PDF, DocumentFormat.IMAGE})

# Spreadsheets are left out of every parser: the SQL tables come from the parse of the knowledge
# base, so all its indexes read the same rows.
DOCUMENT_PARSER_CATALOG: Mapping[DocumentParserName, DocumentParserSpec] = MappingProxyType(
    {
        spec.parser: spec
        for spec in (
            DocumentParserSpec(
                parser=DocumentParserName.TEXT_LAYER,
                label="Text layer",
                description="Reads the text that a file already holds. It skips scans and images.",
                formats=frozenset(DocumentFormat) - TABULAR_FORMATS,
                is_paid=False,
            ),
            DocumentParserSpec(
                parser=DocumentParserName.DOCLING,
                label="Docling",
                description=(
                    "Reads scans, images and tables on your own server. The first run of an "
                    "engine loads its models, so it is slower."
                ),
                formats=frozenset(
                    {
                        DocumentFormat.PDF,
                        DocumentFormat.IMAGE,
                        DocumentFormat.DOCX,
                        DocumentFormat.PPTX,
                    }
                ),
                models=("rapidocr", "easyocr"),
                is_paid=False,
                provider_type=ProviderType.DOCLING,
            ),
            DocumentParserSpec(
                parser=DocumentParserName.VISION,
                label="Vision model",
                description=(
                    "Sends each page as an image to the vision model of your Models screen, and "
                    "describes each figure."
                ),
                formats=PAGED_FORMATS,
                is_paid=True,
            ),
            DocumentParserSpec(
                parser=DocumentParserName.MISTRAL_OCR,
                label="Mistral OCR",
                description="Reads scans, images and tables with the OCR model of Mistral.",
                formats=PAGED_FORMATS,
                models=("mistral-ocr-latest",),
                is_paid=True,
                provider_type=ProviderType.MISTRAL,
            ),
            DocumentParserSpec(
                parser=DocumentParserName.LLAMAPARSE,
                label="LlamaParse",
                description="Reads scans, images and tables. A higher tier costs more per page.",
                formats=PAGED_FORMATS,
                models=("cost_effective", "agentic", "agentic_plus"),
                is_paid=True,
                provider_type=ProviderType.LLAMAPARSE,
            ),
            DocumentParserSpec(
                parser=DocumentParserName.AZURE_DOCUMENT_INTELLIGENCE,
                label="Azure Document Intelligence",
                description="Reads scans, images and tables with the layout model of Azure.",
                formats=PAGED_FORMATS,
                models=("prebuilt-layout",),
                is_paid=True,
                provider_type=ProviderType.AZURE_DOCUMENT_INTELLIGENCE,
            ),
        )
    }
)

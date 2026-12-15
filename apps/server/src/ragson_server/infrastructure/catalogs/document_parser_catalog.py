from collections.abc import Mapping
from types import MappingProxyType

from ragson_sdk.conversion.formats import TABULAR_FORMATS
from ragson_sdk.conversion.schemas import DocumentFormat
from ragson_sdk.ingestion.index_options import DocumentParserName
from ragson_server.infrastructure.catalogs.schemas import DocumentParserSpec, ProviderType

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
                formats=frozenset({DocumentFormat.PDF, DocumentFormat.IMAGE}),
                is_paid=True,
            ),
        )
    }
)

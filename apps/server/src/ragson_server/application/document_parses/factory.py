import httpx

from ragson_sdk.conversion.base import RemoteDocumentConverter
from ragson_sdk.conversion.errors import DocumentParserUnavailableError
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.ingestion.index_options import DocumentParserName
from ragson_sdk.integrations.azure_document_intelligence.document_converter import (
    AzureDocumentIntelligenceConverter,
)
from ragson_sdk.integrations.docling_serve.document_converter import DoclingServeConverter
from ragson_sdk.integrations.llamaparse.document_converter import (
    LLAMA_CLOUD_API_BASE,
    LlamaParseConverter,
)
from ragson_sdk.integrations.mistral_ocr.document_converter import MistralOcrConverter
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.infrastructure.catalogs.document_parser_catalog import DOCUMENT_PARSER_CATALOG
from ragson_server.infrastructure.catalogs.schemas import ProviderCredentials, ProviderType


def required_field(credentials: ProviderCredentials, field_name: str) -> str:
    field_value = credentials.value(field_name)
    if not field_value:
        raise DocumentParserUnavailableError(
            f"{credentials.connection.display_name} has no {field_name}"
        )
    return field_value


def default_model_of(parser: DocumentParserName) -> str:
    return DOCUMENT_PARSER_CATALOG[parser].models[0]


def build_document_parser(
    credentials: ProviderCredentials,
    model: str | None,
    *,
    http_client: httpx.AsyncClient,
    call_attempts: CallAttempts,
    tracing: TracingRuntime | None,
) -> RemoteDocumentConverter:
    match credentials.connection.provider_type:
        case ProviderType.DOCLING:
            return DoclingServeConverter(
                http_client=http_client,
                base_url=required_field(credentials, "api_base"),
                api_key=credentials.value("api_key"),
                ocr_engine=model or default_model_of(DocumentParserName.DOCLING),
                call_attempts=call_attempts,
                tracing=tracing,
            )
        case ProviderType.MISTRAL:
            return MistralOcrConverter(
                http_client=http_client,
                api_key=required_field(credentials, "api_key"),
                model=model or default_model_of(DocumentParserName.MISTRAL_OCR),
                call_attempts=call_attempts,
                tracing=tracing,
            )
        case ProviderType.LLAMAPARSE:
            return LlamaParseConverter(
                http_client=http_client,
                api_key=required_field(credentials, "api_key"),
                base_url=credentials.value("api_base") or LLAMA_CLOUD_API_BASE,
                tier=model or default_model_of(DocumentParserName.LLAMAPARSE),
                call_attempts=call_attempts,
                tracing=tracing,
            )
        case ProviderType.AZURE_DOCUMENT_INTELLIGENCE:
            return AzureDocumentIntelligenceConverter(
                http_client=http_client,
                endpoint=required_field(credentials, "api_base"),
                api_key=required_field(credentials, "api_key"),
                model=model or default_model_of(DocumentParserName.AZURE_DOCUMENT_INTELLIGENCE),
                call_attempts=call_attempts,
                tracing=tracing,
            )
        case _:
            raise DocumentParserUnavailableError(
                f"{credentials.connection.display_name} reads no documents"
            )

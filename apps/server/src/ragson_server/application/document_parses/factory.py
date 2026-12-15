import httpx

from ragson_sdk.conversion.base import RemoteDocumentConverter
from ragson_sdk.conversion.errors import DocumentParserUnavailableError
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.infrastructure.catalogs.schemas import ProviderCredentials


def build_document_parser(
    credentials: ProviderCredentials,
    model: str | None,
    *,
    http_client: httpx.AsyncClient,
    call_attempts: CallAttempts,
    tracing: TracingRuntime | None,
) -> RemoteDocumentConverter:
    match credentials.connection.provider_type:
        case _:
            raise DocumentParserUnavailableError(
                f"{credentials.connection.display_name} reads no documents"
            )

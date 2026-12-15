from collections.abc import Callable

from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.converters.vision import VisionDocumentConverter
from ragson_sdk.conversion.errors import DocumentParserUnavailableError
from ragson_sdk.conversion.page_counting import PdfPages
from ragson_sdk.ingestion.index_options import DocumentParserName, IndexOptions
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.application.providers.errors import (
    MissingProviderRoleError,
    ModelCannotReadImagesError,
)
from ragson_server.application.providers.factory import ProviderFactory
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.application.providers.service import (
    BROKEN_DEFAULT_ERRORS,
    ProviderConnectionService,
)
from ragson_server.infrastructure.catalogs.document_parser_catalog import DOCUMENT_PARSER_CATALOG
from ragson_server.infrastructure.catalogs.provider_catalog import PROVIDER_CATALOG
from ragson_server.infrastructure.catalogs.schemas import DocumentParserSpec, ProviderType
from ragson_server.infrastructure.connections.schemas import ConnectionState

NO_VISION_MODEL_REASON = "Choose a vision model in Models."
UNUSABLE_VISION_MODEL_ERRORS = (ModelCannotReadImagesError, *BROKEN_DEFAULT_ERRORS)


class DocumentParserResolver:
    """Finds the connection of a parser. The index names its parser, so there is no default."""

    def __init__(
        self,
        *,
        connections: ProviderConnectionService,
        factory: ProviderFactory,
        roles: ProviderSelectionResolver,
        pdf_pages: PdfPages,
        text_layer: Callable[[], DocumentConverter],
        tracing: TracingRuntime,
    ) -> None:
        self._connections = connections
        self._factory = factory
        self._roles = roles
        self._pdf_pages = pdf_pages
        self._text_layer = text_layer
        self._tracing = tracing

    async def converter_for(self, options: IndexOptions) -> DocumentConverter:
        options = await self.resolved_options(options)
        if options.parser is None or options.parser is DocumentParserName.TEXT_LAYER:
            return self._text_layer()
        if options.parser is DocumentParserName.VISION:
            model_key = await self._roles.resolve_vision_llm(options.parser_model)
            return VisionDocumentConverter(
                language_model=await self._factory.language_model(model_key),
                pdf_pages=self._pdf_pages,
                tracing=self._tracing,
            )
        provider_type = DOCUMENT_PARSER_CATALOG[options.parser].provider_type
        connection_id = await self._connection_id(provider_type) if provider_type else None
        if connection_id is None:
            raise DocumentParserUnavailableError(await self.unavailable_reason(options.parser))
        return await self._factory.document_parser(connection_id, options.parser_model)

    async def resolved_options(self, options: IndexOptions) -> IndexOptions:
        """Names the model too, so the index id and the cache tell two models apart."""
        if options.parser is None:
            return options
        if options.parser is DocumentParserName.VISION:
            return options.model_copy(
                update={"parser_model": await self._vision_model(options.parser_model)}
            )
        reason = await self.unavailable_reason(options.parser)
        if reason is not None:
            raise DocumentParserUnavailableError(reason)
        spec = DOCUMENT_PARSER_CATALOG[options.parser]
        return options.model_copy(update={"parser_model": _parser_model(spec, options)})

    async def _vision_model(self, model: str | None) -> str:
        try:
            return (await self._roles.resolve_vision_llm(model)).model
        except MissingProviderRoleError as error:
            raise DocumentParserUnavailableError(NO_VISION_MODEL_REASON) from error
        except UNUSABLE_VISION_MODEL_ERRORS as error:
            raise DocumentParserUnavailableError(str(error)) from error

    async def unavailable_reason(self, parser: DocumentParserName) -> str | None:
        if parser is DocumentParserName.VISION:
            try:
                await self._vision_model(None)
            except DocumentParserUnavailableError as error:
                return str(error)
            return None
        provider_type = DOCUMENT_PARSER_CATALOG[parser].provider_type
        if provider_type is None or await self._connection_id(provider_type) is not None:
            return None
        return f"Connect {PROVIDER_CATALOG[provider_type].display_name} in Models."

    async def _connection_id(self, provider_type: ProviderType) -> str | None:
        return next(
            (
                view.connection_id
                for view in await self._connections.list_connections()
                if view.provider_type is provider_type
                and view.status.state is not ConnectionState.LOCKED
            ),
            None,
        )


def _parser_model(spec: DocumentParserSpec, options: IndexOptions) -> str | None:
    if options.parser_model is None:
        return spec.models[0] if spec.models else None
    if options.parser_model not in spec.models:
        choices = f"use one of: {', '.join(spec.models)}" if spec.models else "it has no models"
        raise DocumentParserUnavailableError(
            f"{spec.label} has no model {options.parser_model}; {choices}."
        )
    return options.parser_model

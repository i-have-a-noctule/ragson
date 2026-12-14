from dataclasses import dataclass

from ragson_sdk.authoring.schemas import BundleComposerName
from ragson_sdk.core.errors import ModelUnavailableError
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.language_models.base import LanguageModel
from ragson_server.application.knowledge_base_drafts.schemas import (
    DraftOrganiser,
    DraftOrganiserInfo,
)
from ragson_server.application.providers.errors import ProviderError
from ragson_server.application.providers.factory import ProviderFactory
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.application.providers.role_schemas import ProviderSelection
from ragson_server.application.providers.schemas import ResolvedRoleKey
from ragson_server.application.providers.service import LOCAL_CONNECTION_ID
from ragson_server.config import Settings
from ragson_server.infrastructure.connections.errors import ConnectionManagementError
from ragson_server.infrastructure.local_models.errors import (
    LocalModelError,
    LocalModelNotDownloadedError,
)

ORGANISER_UNAVAILABLE_ERRORS = (
    ProviderError,
    ConnectionManagementError,
    LocalModelError,
    ModelUnavailableError,
)
# The wizard offers these two; hybrid_topic stays only to regenerate knowledge bases built with it.
OFFERED_COMPOSERS = (BundleComposerName.SEMANTIC_TOPIC, BundleComposerName.AGENTIC)


@dataclass(frozen=True)
class ComposerModels:
    embedding_model: EmbeddingModel | None = None
    language_model: LanguageModel | None = None


class OrganiserModelResolver:
    def __init__(
        self,
        *,
        resolver: ProviderSelectionResolver,
        factory: ProviderFactory,
        settings: Settings,
    ) -> None:
        self._resolver = resolver
        self._factory = factory
        self._settings = settings

    async def resolved_organiser(
        self, composer: BundleComposerName, language_model: ProviderSelection | None
    ) -> DraftOrganiser:
        match composer:
            case BundleComposerName.SEMANTIC_TOPIC:
                key = await self._embedding_key()
                return DraftOrganiser(composer=composer, embedding_model=key.model)
            case BundleComposerName.AGENTIC:
                key = await self._resolver.resolve_tool_calling_language_model(language_model)
                return DraftOrganiser(
                    composer=composer,
                    language_model=ProviderSelection(
                        connection_id=key.connection_id, model=key.model
                    ),
                )
            case BundleComposerName.HYBRID_TOPIC:
                return DraftOrganiser(composer=composer)

    async def models_for(self, organiser: DraftOrganiser) -> ComposerModels:
        match organiser.composer:
            case BundleComposerName.SEMANTIC_TOPIC:
                return ComposerModels(
                    embedding_model=await self._factory.embedding_model(await self._embedding_key())
                )
            case BundleComposerName.AGENTIC:
                key = await self._resolver.resolve_tool_calling_language_model(
                    organiser.language_model
                )
                return ComposerModels(language_model=await self._factory.language_model(key))
            case BundleComposerName.HYBRID_TOPIC:
                return ComposerModels()

    async def organisers(self) -> list[DraftOrganiserInfo]:
        return [await self._organiser_info(composer) for composer in OFFERED_COMPOSERS]

    async def _organiser_info(self, composer: BundleComposerName) -> DraftOrganiserInfo:
        try:
            organiser = await self.resolved_organiser(composer, None)
        except ORGANISER_UNAVAILABLE_ERRORS as error:
            return DraftOrganiserInfo(
                composer=composer,
                available=False,
                unavailable_reason=str(error),
                needs_model_download=isinstance(error, LocalModelNotDownloadedError),
                model=self._settings.authoring_embedding_model
                if composer is BundleComposerName.SEMANTIC_TOPIC
                else None,
            )
        language_model = organiser.language_model
        return DraftOrganiserInfo(
            composer=composer,
            available=True,
            model=organiser.embedding_model or (language_model.model if language_model else None),
            connection_id=language_model.connection_id if language_model else LOCAL_CONNECTION_ID,
        )

    async def _embedding_key(self) -> ResolvedRoleKey:
        return await self._resolver.resolve_embedding(
            ProviderSelection(
                connection_id=LOCAL_CONNECTION_ID, model=self._settings.authoring_embedding_model
            )
        )

from collections.abc import Iterator, Sequence
from contextlib import contextmanager

from fastapi import HTTPException, status

from ragson_sdk.chunks.schemas import ConceptFilter
from ragson_sdk.core.errors import ModelUnavailableError
from ragson_sdk.decisions.errors import DecisionError
from ragson_sdk.embeddings.errors import EmbeddingError
from ragson_sdk.entity_graphs.errors import EntityGraphMissingError
from ragson_sdk.graph_stores.errors import GraphStoreError, KnowledgeGraphMissingError
from ragson_sdk.knowledge.errors import UnknownKnowledgeBaseError
from ragson_sdk.language_models.errors import LanguageModelError
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.query_enrichment.errors import EnrichmentUnavailableError
from ragson_sdk.query_enrichment.schemas import QueryEnrichmentConfig
from ragson_sdk.reranking.errors import RerankingError
from ragson_sdk.retrieval.errors import (
    ConceptFilterUnsupportedError,
    EmbeddingDimensionMismatchError,
)
from ragson_sdk.strategies.errors import EnrichmentUnsupportedError, StrategyUnavailableError
from ragson_sdk.strategies.schemas import StrategyName, StrategyParameterSet
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.errors import VectorStoreError
from ragson_server.application.entity_graphs.errors import EntityGraphNotReadyError
from ragson_server.application.entity_graphs.readiness import ensure_entity_graph_ready
from ragson_server.application.entity_graphs.service import EntityGraphs
from ragson_server.application.indexes.defaults import DefaultIndexes, default_index_search
from ragson_server.application.indexes.errors import DefaultIndexesDifferError
from ragson_server.application.indexes.schemas import DefaultIndexSearch
from ragson_server.application.indexes.stores import VectorStoreTargets
from ragson_server.application.infrastructure.errors import (
    InfrastructureKindMismatchError,
    InfrastructureUnavailableError,
    MissingInfrastructureConnectionError,
)
from ragson_server.application.knowledge_bases.errors import KnowledgeBaseNotIngestedError
from ragson_server.application.knowledge_bases.service import ensure_knowledge_bases_ready
from ragson_server.application.providers.errors import (
    CapabilityNotEnabledError,
    MissingEmbeddingConnectionError,
    MissingProviderRoleError,
    ModelCannotCallToolsError,
    ModelNotFoundError,
)
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.application.providers.role_schemas import ProviderSelection, ProviderSelections
from ragson_server.application.providers.schemas import ResolvedProviders, ResolvedRoleKey
from ragson_server.application.strategies.availability import ensure_strategy_available
from ragson_server.application.strategies.errors import (
    RescoreNotSelectableError,
    ScopeNotFilterableError,
)
from ragson_server.application.strategies.query_enrichment import ensure_query_enrichment_possible
from ragson_server.application.strategies.rescore import ensure_rescore_selectable
from ragson_server.application.strategies.schemas import StrategyComponents
from ragson_server.application.strategies.scope import ensure_scope_filterable
from ragson_server.config import Settings
from ragson_server.infrastructure.connections.errors import (
    InvalidConnectionConfigurationError,
    SecretDecryptionError,
    SecretsStorageUnavailableError,
    UnknownConnectionError,
)
from ragson_server.infrastructure.local_models.errors import LocalModelNotDownloadedError
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

INGEST_HINT_TEMPLATE = "{error}. Build it with POST /knowledge-bases/{knowledge_base_id}/indexes"
UPSTREAM_PROVIDER_ERRORS = (
    LanguageModelError,
    EmbeddingError,
    RerankingError,
    DecisionError,
    VectorStoreError,
    GraphStoreError,
)
QUERY_ENRICHMENT_CONFIGURATION_ERRORS = (EnrichmentUnsupportedError, EnrichmentUnavailableError)
CONFLICTING_EXECUTION_ERRORS = (
    ConceptFilterUnsupportedError,
    EmbeddingDimensionMismatchError,
    EntityGraphMissingError,
    KnowledgeGraphMissingError,
    LocalModelNotDownloadedError,
    ModelUnavailableError,
)
INVALID_PROVIDER_SELECTION_ERRORS = (
    MissingProviderRoleError,
    ModelCannotCallToolsError,
    UnknownConnectionError,
    CapabilityNotEnabledError,
    InvalidConnectionConfigurationError,
    ModelNotFoundError,
)
UNAVAILABLE_PROVIDER_ERRORS = (
    MissingEmbeddingConnectionError,
    SecretsStorageUnavailableError,
    LocalModelNotDownloadedError,
    ModelUnavailableError,
)
DEFAULT_EMBEDDING_FAILURES = (
    *INVALID_PROVIDER_SELECTION_ERRORS,
    *UNAVAILABLE_PROVIDER_ERRORS,
    SecretDecryptionError,
)
SECRET_DECRYPTION_DETAIL = (
    "stored provider secrets cannot be decrypted; check PROVIDER_SECRETS_MASTER_KEYS"
)


@contextmanager
def provider_selection_errors_to_http() -> Iterator[None]:
    try:
        yield
    except INVALID_PROVIDER_SELECTION_ERRORS as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error
    except UNAVAILABLE_PROVIDER_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except SecretDecryptionError as error:
        logger.error("provider_secret_decryption_failed", error=str(error))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=SECRET_DECRYPTION_DETAIL
        ) from error


async def resolve_providers_or_http(
    selections: ProviderSelections, resolver: ProviderSelectionResolver
) -> ResolvedProviders:
    with provider_selection_errors_to_http():
        return await resolver.resolve(selections)


async def resolve_embedding_or_http(
    selection: ProviderSelection | None, resolver: ProviderSelectionResolver
) -> ResolvedRoleKey:
    with provider_selection_errors_to_http():
        return await resolver.resolve_embedding(selection)


async def role_embedding_model_or_none(resolver: ProviderSelectionResolver) -> str | None:
    try:
        return (await resolver.resolve_embedding(None)).model
    except DEFAULT_EMBEDDING_FAILURES:
        return None


async def default_index_search_or_http(
    knowledge_base_ids: Sequence[str],
    targets: VectorStoreTargets,
    defaults: DefaultIndexes,
    resolver: ProviderSelectionResolver,
) -> DefaultIndexSearch | None:
    """The store and embedding of the default index of the knowledge bases."""
    try:
        with provider_selection_errors_to_http():
            return await default_index_search(
                knowledge_base_ids,
                await targets.every_target(),
                defaults,
                resolver,
                current_embedding_model=await role_embedding_model_or_none(resolver),
            )
    except DefaultIndexesDifferError as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error


async def ensure_knowledge_bases_ready_or_http(
    knowledge_base_ids: Sequence[str],
    settings: Settings,
    vector_store: VectorStore,
    lexical_store: LexicalStore,
    embedding_model_name: str,
    index_ids: Sequence[str],
    *,
    vector_store_connection_id: str,
    vector_store_name: str | None = None,
) -> None:
    try:
        await ensure_knowledge_bases_ready(
            knowledge_base_ids,
            settings,
            vector_store,
            lexical_store,
            embedding_model_name,
            index_ids,
            vector_store_connection_id=vector_store_connection_id,
            vector_store_name=vector_store_name,
        )
    except UnknownKnowledgeBaseError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except KnowledgeBaseNotIngestedError as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=INGEST_HINT_TEMPLATE.format(
                error=error, knowledge_base_id=error.knowledge_base_id
            ),
        ) from error


def ensure_query_enrichment_possible_or_http(
    strategy: StrategyName, config: QueryEnrichmentConfig, components: StrategyComponents
) -> None:
    try:
        ensure_query_enrichment_possible(strategy, config, components)
    except QUERY_ENRICHMENT_CONFIGURATION_ERRORS as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error


def ensure_strategy_available_or_http(
    strategy: StrategyName, parameters: StrategyParameterSet, components: StrategyComponents
) -> None:
    try:
        ensure_strategy_available(strategy, parameters.parameters_of(strategy), components)
    except StrategyUnavailableError as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error


async def ensure_rescore_selectable_or_http(
    strategy: StrategyName,
    parameters: StrategyParameterSet,
    components: StrategyComponents,
    knowledge_base_ids: Sequence[str],
    index_id: str,
    *,
    contender_name: str | None = None,
) -> None:
    try:
        await ensure_rescore_selectable(
            parameters.parameters_of(strategy),
            components,
            knowledge_base_ids,
            index_id,
            contender_name=contender_name,
        )
    except RescoreNotSelectableError as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error


async def ensure_scope_filterable_or_http(
    concept_filter: ConceptFilter | None,
    components: StrategyComponents,
    knowledge_base_ids: Sequence[str],
    index_id: str,
    *,
    contender_name: str | None = None,
) -> None:
    try:
        await ensure_scope_filterable(
            concept_filter,
            components,
            knowledge_base_ids,
            index_id,
            contender_name=contender_name,
        )
    except ScopeNotFilterableError as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error


async def ensure_entity_graph_ready_or_http(
    strategy: StrategyName,
    components: StrategyComponents,
    knowledge_base_ids: Sequence[str],
    index_id: str,
    entity_graphs: EntityGraphs,
    *,
    contender_name: str | None = None,
) -> None:
    try:
        await ensure_entity_graph_ready(
            strategy,
            components,
            knowledge_base_ids,
            index_id,
            entity_graphs,
            contender_name=contender_name,
        )
    except EntityGraphNotReadyError as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error


@contextmanager
def vector_store_target_errors_to_http() -> Iterator[None]:
    try:
        yield
    except (UnknownConnectionError, InfrastructureKindMismatchError) as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error
    except (MissingInfrastructureConnectionError, InfrastructureUnavailableError) as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error

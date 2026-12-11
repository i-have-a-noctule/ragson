from collections.abc import Iterable, Iterator, Sequence
from contextlib import contextmanager

from fastapi import HTTPException, status

from rag_sdk.core.errors import ModelUnavailableError
from rag_sdk.decisions.errors import DecisionError
from rag_sdk.embeddings.errors import EmbeddingError
from rag_sdk.graph_stores.errors import GraphStoreError
from rag_sdk.knowledge.errors import UnknownKnowledgeBaseError
from rag_sdk.language_models.errors import LanguageModelError
from rag_sdk.query_enrichment.errors import EnrichmentUnavailableError
from rag_sdk.query_enrichment.schemas import QueryEnrichmentConfig
from rag_sdk.reranking.errors import RerankingError
from rag_sdk.retrieval.errors import ConceptFilterUnsupportedError, EmbeddingDimensionMismatchError
from rag_sdk.strategies.errors import EnrichmentUnsupportedError, StrategyUnavailableError
from rag_sdk.strategies.schemas import StrategyName
from rag_sdk.vector_stores.base import VectorStore
from rag_sdk.vector_stores.errors import VectorStoreError
from rag_server.application.execution.service import ensure_strategies_available
from rag_server.application.infrastructure.errors import (
    InfrastructureKindMismatchError,
    InfrastructureUnavailableError,
    MissingInfrastructureConnectionError,
)
from rag_server.application.infrastructure.resolution import InfrastructureResolver
from rag_server.application.knowledge_bases.errors import KnowledgeBaseNotIngestedError
from rag_server.application.knowledge_bases.service import ensure_knowledge_bases_ready
from rag_server.application.providers.errors import (
    CapabilityNotEnabledError,
    MissingProviderRoleError,
    ModelCannotCallToolsError,
    ModelNotFoundError,
)
from rag_server.application.providers.resolution import ProviderSelectionResolver
from rag_server.application.providers.role_schemas import ProviderSelection, ProviderSelections
from rag_server.application.providers.schemas import ResolvedProviders, ResolvedRoleKey
from rag_server.application.strategies.query_enrichment import ensure_query_enrichment_possible
from rag_server.application.strategies.schemas import StrategyComponents
from rag_server.config import Settings
from rag_server.infrastructure.connections.errors import (
    InvalidConnectionConfigurationError,
    SecretDecryptionError,
    SecretsStorageUnavailableError,
    UnknownConnectionError,
)
from rag_server.infrastructure.local_models.errors import LocalModelNotDownloadedError
from rag_server.logging_config import get_logger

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
    SecretsStorageUnavailableError,
    LocalModelNotDownloadedError,
    ModelUnavailableError,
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


def resolve_providers_or_http(
    selections: ProviderSelections, resolver: ProviderSelectionResolver
) -> ResolvedProviders:
    with provider_selection_errors_to_http():
        return resolver.resolve(selections)


def resolve_embedding_or_http(
    selection: ProviderSelection | None, resolver: ProviderSelectionResolver
) -> ResolvedRoleKey:
    with provider_selection_errors_to_http():
        return resolver.resolve_embedding(selection)


def ensure_knowledge_bases_ready_or_http(
    knowledge_base_ids: Sequence[str],
    settings: Settings,
    vector_store: VectorStore,
    embedding_model_name: str,
    index_ids: Sequence[str],
    *,
    vector_store_name: str | None = None,
) -> None:
    try:
        ensure_knowledge_bases_ready(
            knowledge_base_ids,
            settings,
            vector_store,
            embedding_model_name,
            index_ids,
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


def ensure_strategies_available_or_http(
    strategies: Iterable[StrategyName], resolver: InfrastructureResolver
) -> None:
    try:
        ensure_strategies_available(
            strategies,
            satisfied_requirements=resolver.satisfied_strategy_requirements(),
        )
    except StrategyUnavailableError as error:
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

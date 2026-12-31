from fastapi import Depends

from ragson_sdk.core.schemas import DEFAULT_INDEX_ID
from ragson_sdk.evaluation.evaluators.answer_evaluator import AnswerEvaluator
from ragson_server.api.dependencies import (
    default_index_search_or_http,
    provider_selection_errors_to_http,
    resolve_providers_or_http,
    vector_store_target_errors_to_http,
)
from ragson_server.api.rag.schemas import ExecuteQueryRequest
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.indexes.defaults import DefaultIndexes
from ragson_server.application.indexes.schemas import DefaultIndexSearch
from ragson_server.application.indexes.stores import VectorStoreTargets
from ragson_server.application.jobs.contenders import uses_index
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.application.providers.schemas import ResolvedProviders
from ragson_server.application.strategies.schemas import StrategyComponents
from ragson_server.composition import (
    get_answer_evaluator,
    get_client_leases,
    get_default_indexes,
    get_provider_selection_resolver,
    get_strategy_components,
    get_vector_store_targets,
)


async def get_default_index_search(
    request: ExecuteQueryRequest,
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
    targets: VectorStoreTargets = Depends(get_vector_store_targets),
    defaults: DefaultIndexes = Depends(get_default_indexes),
) -> DefaultIndexSearch | None:
    """A query on the default index that names no embedding searches it where it lives."""
    searches_default_index = (
        uses_index(request.strategy)
        and request.providers.embedding is None
        and request.index_id == DEFAULT_INDEX_ID
    )
    if not searches_default_index:
        return None
    return await default_index_search_or_http(
        request.knowledge_base_ids, targets, defaults, resolver
    )


async def get_query_providers(
    request: ExecuteQueryRequest,
    search: DefaultIndexSearch | None = Depends(get_default_index_search),
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
) -> ResolvedProviders:
    selections = request.providers
    if search is not None and search.embedding is not None:
        selections = selections.model_copy(update={"embedding": search.embedding})
    return await resolve_providers_or_http(selections, resolver)


async def get_execution_components(
    providers: ResolvedProviders = Depends(get_query_providers),
    search: DefaultIndexSearch | None = Depends(get_default_index_search),
    targets: VectorStoreTargets = Depends(get_vector_store_targets),
    leases: ClientLeases = Depends(get_client_leases),
) -> StrategyComponents:
    infrastructure_key = None
    if search is not None:
        with vector_store_target_errors_to_http():
            infrastructure_key = await targets.infrastructure_key(
                await targets.target(search.vector_store_connection_id)
            )
    with provider_selection_errors_to_http():
        return await get_strategy_components(providers, infrastructure_key, leases)


async def get_execution_evaluator(
    providers: ResolvedProviders = Depends(get_query_providers),
) -> AnswerEvaluator:
    with provider_selection_errors_to_http():
        return await get_answer_evaluator(providers)

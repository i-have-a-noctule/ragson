from fastapi import Depends

from ragson_sdk.evaluation.evaluators.answer_evaluator import AnswerEvaluator
from ragson_server.api.dependencies import (
    provider_selection_errors_to_http,
    resolve_providers_or_http,
)
from ragson_server.api.rag.schemas import ExecuteQueryRequest
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.application.providers.schemas import ResolvedProviders
from ragson_server.application.strategies.schemas import StrategyComponents
from ragson_server.composition import (
    get_answer_evaluator,
    get_client_leases,
    get_provider_selection_resolver,
    get_strategy_components,
)


async def get_query_providers(
    request: ExecuteQueryRequest,
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
) -> ResolvedProviders:
    return await resolve_providers_or_http(request.providers, resolver)


async def get_execution_components(
    providers: ResolvedProviders = Depends(get_query_providers),
    leases: ClientLeases = Depends(get_client_leases),
) -> StrategyComponents:
    with provider_selection_errors_to_http():
        return await get_strategy_components(providers, None, leases)


async def get_execution_evaluator(
    providers: ResolvedProviders = Depends(get_query_providers),
) -> AnswerEvaluator:
    with provider_selection_errors_to_http():
        return await get_answer_evaluator(providers)

from fastapi import Depends

from ragson_sdk.evaluation.evaluators.answer_evaluator import AnswerEvaluator
from ragson_server.api.dependencies import (
    provider_selection_errors_to_http,
    resolve_providers_or_http,
)
from ragson_server.api.rag.schemas import ExecuteQueryRequest
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.application.providers.schemas import ResolvedProviders
from ragson_server.application.strategies.schemas import StrategyComponents
from ragson_server.composition import (
    get_answer_evaluator,
    get_provider_selection_resolver,
    get_strategy_components,
)


def get_query_providers(
    request: ExecuteQueryRequest,
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
) -> ResolvedProviders:
    return resolve_providers_or_http(request.providers, resolver)


def get_execution_components(
    providers: ResolvedProviders = Depends(get_query_providers),
) -> StrategyComponents:
    with provider_selection_errors_to_http():
        return get_strategy_components(providers)


def get_execution_evaluator(
    providers: ResolvedProviders = Depends(get_query_providers),
) -> AnswerEvaluator:
    with provider_selection_errors_to_http():
        return get_answer_evaluator(providers)

from fastapi import Depends

from rag_sdk.evaluation.evaluators.answer_evaluator import AnswerEvaluator
from rag_server.api.dependencies import provider_selection_errors_to_http, resolve_providers_or_http
from rag_server.api.rag.schemas import ExecuteQueryRequest
from rag_server.application.jobs.schemas import BatchExecution, BatchRequest
from rag_server.application.providers.resolution import ProviderSelectionResolver
from rag_server.application.providers.schemas import ResolvedProviders
from rag_server.application.strategies.schemas import StrategyComponents
from rag_server.composition import (
    get_answer_evaluator,
    get_batch_execution,
    get_provider_selection_resolver,
    get_strategy_components,
)


def get_query_providers(
    request: ExecuteQueryRequest,
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
) -> ResolvedProviders:
    return resolve_providers_or_http(request.providers, resolver)


def get_batch_providers(
    request: BatchRequest,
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


def get_batch_job_execution(
    providers: ResolvedProviders = Depends(get_batch_providers),
) -> BatchExecution:
    with provider_selection_errors_to_http():
        return get_batch_execution(providers)

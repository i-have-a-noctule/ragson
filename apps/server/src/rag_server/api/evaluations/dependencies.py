from fastapi import Depends

from rag_server.api.dependencies import provider_selection_errors_to_http, resolve_providers_or_http
from rag_server.application.jobs.schemas import BatchExecution, EvaluationRequest
from rag_server.application.providers.resolution import ProviderSelectionResolver
from rag_server.application.providers.schemas import ResolvedProviders
from rag_server.composition import get_batch_execution, get_provider_selection_resolver


def get_evaluation_providers(
    request: EvaluationRequest,
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
) -> ResolvedProviders:
    return resolve_providers_or_http(request.providers, resolver)


def get_evaluation_execution(
    providers: ResolvedProviders = Depends(get_evaluation_providers),
) -> BatchExecution:
    with provider_selection_errors_to_http():
        return get_batch_execution(providers)

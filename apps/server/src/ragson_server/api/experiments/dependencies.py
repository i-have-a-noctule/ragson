from collections.abc import Generator
from contextlib import contextmanager

from fastapi import Depends, HTTPException, status

from ragson_sdk.core.schemas import DEFAULT_INDEX_ID
from ragson_server.api.dependencies import (
    default_index_search_or_http,
    provider_selection_errors_to_http,
    resolve_providers_or_http,
    vector_store_target_errors_to_http,
)
from ragson_server.api.evaluators.dependencies import get_evaluator_library, get_judge_prompts
from ragson_server.api.prompts.dependencies import get_prompt_library
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.evaluators.errors import UnknownEvaluatorError
from ragson_server.application.evaluators.service import EvaluatorLibraryService
from ragson_server.application.experiment_reports.errors import ExperimentReportError
from ragson_server.application.indexes.defaults import DefaultIndexes
from ragson_server.application.indexes.stores import VectorStoreTargets
from ragson_server.application.infrastructure.schemas import StoreProvenance
from ragson_server.application.jobs.contenders import plan_experiment_execution, uses_index
from ragson_server.application.jobs.errors import (
    ContenderCannotCallToolsError,
    CustomEvaluatorsNeedDecisionModelError,
    ExperimentNotRescorableError,
    ExperimentNotResumableError,
    ExperimentNotRunningError,
    ExperimentStillRunningError,
    UnknownExperimentRunError,
    UnreadableExperimentError,
)
from ragson_server.application.jobs.runtime import ConnectionGates
from ragson_server.application.jobs.schemas import (
    BatchExecution,
    ContenderRequest,
    ExecutionForSelections,
    ExperimentExecution,
    ExperimentRequest,
)
from ragson_server.application.judge_prompts.service import JudgePromptService
from ragson_server.application.prompts.errors import UnknownAnswerApproachError
from ragson_server.application.prompts.service import PromptLibraryService
from ragson_server.application.providers.generation_settings import GenerationSettingsService
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.application.providers.role_schemas import ProviderSelections
from ragson_server.application.testsets.errors import (
    EmptyTestsetSelectionError,
    TestsetNotAssignedError,
    UnknownExperimentCasesError,
)
from ragson_server.composition import (
    get_batch_execution,
    get_client_leases,
    get_connection_gates,
    get_default_indexes,
    get_generation_settings_service,
    get_provider_selection_resolver,
    get_stores_used,
    get_vector_store_targets,
)
from ragson_server.infrastructure.app_database.errors import (
    AppDatabaseOperationError,
    UnknownExperimentError,
    UnknownTestsetError,
)
from ragson_server.logging_config import get_logger

BAD_REQUEST_ERRORS = (UnknownExperimentCasesError, ExperimentReportError)
NOT_FOUND_ERRORS = (UnknownTestsetError, UnknownExperimentError, UnknownExperimentRunError)
CONFLICT_ERRORS = (
    TestsetNotAssignedError,
    EmptyTestsetSelectionError,
    ExperimentNotRescorableError,
    ExperimentNotResumableError,
    ExperimentNotRunningError,
    ExperimentStillRunningError,
)
GONE_ERRORS = (UnreadableExperimentError,)
UNPROCESSABLE_ERRORS = (ContenderCannotCallToolsError, CustomEvaluatorsNeedDecisionModelError)
PLANNING_ERRORS = (
    UnknownAnswerApproachError,
    UnknownEvaluatorError,
    CustomEvaluatorsNeedDecisionModelError,
)
UNAVAILABLE_ERRORS = (AppDatabaseOperationError,)

logger = get_logger(__name__)


def get_execution_for_selections(
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
    targets: VectorStoreTargets = Depends(get_vector_store_targets),
    leases: ClientLeases = Depends(get_client_leases),
) -> ExecutionForSelections:
    async def execution_for(
        selections: ProviderSelections, vector_store_connection_id: str | None
    ) -> BatchExecution:
        providers = await resolve_providers_or_http(selections, resolver)
        with vector_store_target_errors_to_http():
            target = await targets.target(vector_store_connection_id)
            infrastructure_key = await targets.infrastructure_key(target)
        with provider_selection_errors_to_http():
            return await get_batch_execution(
                providers, infrastructure_key, await target.provenance(), leases
            )

    return execution_for


async def _with_default_index_embeddings(
    request: ExperimentRequest,
    resolver: ProviderSelectionResolver,
    targets: VectorStoreTargets,
    defaults: DefaultIndexes,
) -> ExperimentRequest:
    """A contender on the default index that names no embedding searches it where it lives."""
    contenders: list[ContenderRequest] = []
    for contender in request.contenders:
        names_embedding = (contender.providers.embedding or request.providers.embedding) is not None
        searches_default_index = (
            uses_index(contender.strategy)
            and not names_embedding
            and contender.index_id == DEFAULT_INDEX_ID
        )
        search = (
            None
            if not searches_default_index
            else await default_index_search_or_http(
                [request.knowledge_base_id], targets, defaults, resolver
            )
        )
        other_store = search is not None and contender.vector_store_connection_id not in (
            None,
            search.vector_store_connection_id,
        )
        if search is None or other_store:
            contenders.append(contender)
            continue
        contenders.append(
            contender.model_copy(
                update={
                    "providers": contender.providers.model_copy(
                        update={"embedding": search.embedding}
                    ),
                    "vector_store_connection_id": search.vector_store_connection_id,
                }
            )
        )
    return request.model_copy(update={"contenders": contenders})


async def get_experiment_execution(
    request: ExperimentRequest,
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
    targets: VectorStoreTargets = Depends(get_vector_store_targets),
    defaults: DefaultIndexes = Depends(get_default_indexes),
    execution_for: ExecutionForSelections = Depends(get_execution_for_selections),
    connection_gates: ConnectionGates = Depends(get_connection_gates),
    stores_used: tuple[StoreProvenance, ...] = Depends(get_stores_used),
    generation_settings: GenerationSettingsService = Depends(get_generation_settings_service),
    approaches: PromptLibraryService = Depends(get_prompt_library),
    evaluators: EvaluatorLibraryService = Depends(get_evaluator_library),
    judge_prompts: JudgePromptService = Depends(get_judge_prompts),
) -> ExperimentExecution:
    with planning_errors_to_http():
        return await plan_experiment_execution(
            await _with_default_index_embeddings(request, resolver, targets, defaults),
            execution_for,
            connection_gates,
            stores_used,
            resolve_approach=approaches.resolve,
            resolve_evaluators=evaluators.resolve,
            default_temperatures=await generation_settings.default_temperatures(),
            judge_prompts=await judge_prompts.edited(),
        )


@contextmanager
def planning_errors_to_http() -> Generator[None, None, None]:
    try:
        yield
    except PLANNING_ERRORS as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error


@contextmanager
def experiment_errors_to_http() -> Generator[None, None, None]:
    try:
        yield
    except BAD_REQUEST_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(error)) from error
    except NOT_FOUND_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except CONFLICT_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except GONE_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_410_GONE, detail=str(error)) from error
    except UNPROCESSABLE_ERRORS as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error
    except UNAVAILABLE_ERRORS as error:
        logger.error("experiment_store_unavailable", error=str(error))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error

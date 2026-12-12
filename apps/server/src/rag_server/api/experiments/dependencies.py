from collections.abc import Generator
from contextlib import contextmanager

from fastapi import Depends, HTTPException, status

from rag_server.api.dependencies import (
    provider_selection_errors_to_http,
    resolve_providers_or_http,
    vector_store_target_errors_to_http,
)
from rag_server.api.evaluators.dependencies import get_evaluator_library
from rag_server.api.prompts.dependencies import get_prompt_library
from rag_server.application.evaluators.errors import UnknownEvaluatorError
from rag_server.application.evaluators.service import EvaluatorLibraryService
from rag_server.application.experiment_reports.errors import ExperimentReportError
from rag_server.application.indexes.stores import VectorStoreTargets
from rag_server.application.infrastructure.schemas import StoreProvenance
from rag_server.application.jobs.contenders import plan_experiment_execution
from rag_server.application.jobs.errors import (
    ContenderCannotCallToolsError,
    CustomEvaluatorsNeedDecisionModelError,
    ExperimentNotRescorableError,
    ExperimentStillRunningError,
    UnknownExperimentRunError,
    UnreadableExperimentError,
)
from rag_server.application.jobs.runtime import ExperimentRuntime
from rag_server.application.jobs.schemas import (
    BatchExecution,
    ExecutionForSelections,
    ExperimentExecution,
    ExperimentRequest,
)
from rag_server.application.prompts.errors import UnknownAnswerApproachError
from rag_server.application.prompts.service import PromptLibraryService
from rag_server.application.providers.generation_settings import GenerationSettingsService
from rag_server.application.providers.resolution import ProviderSelectionResolver
from rag_server.application.providers.role_schemas import ProviderSelections
from rag_server.application.testsets.errors import (
    EmptyTestsetSelectionError,
    TestsetNotAssignedError,
    UnknownExperimentCasesError,
)
from rag_server.composition import (
    get_batch_execution,
    get_experiment_runtime,
    get_generation_settings_service,
    get_provider_selection_resolver,
    get_stores_used,
    get_vector_store_targets,
)
from rag_server.infrastructure.app_database.errors import (
    AppDatabaseOperationError,
    UnknownExperimentError,
    UnknownTestsetError,
)
from rag_server.logging_config import get_logger

BAD_REQUEST_ERRORS = (UnknownExperimentCasesError, ExperimentReportError)
NOT_FOUND_ERRORS = (UnknownTestsetError, UnknownExperimentError, UnknownExperimentRunError)
CONFLICT_ERRORS = (
    TestsetNotAssignedError,
    EmptyTestsetSelectionError,
    ExperimentNotRescorableError,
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
) -> ExecutionForSelections:
    def execution_for(
        selections: ProviderSelections, vector_store_connection_id: str | None
    ) -> BatchExecution:
        providers = resolve_providers_or_http(selections, resolver)
        with vector_store_target_errors_to_http():
            target = targets.target(vector_store_connection_id)
            infrastructure_key = targets.infrastructure_key(target)
        with provider_selection_errors_to_http():
            return get_batch_execution(providers, infrastructure_key, target.provenance)

    return execution_for


def get_experiment_execution(
    request: ExperimentRequest,
    execution_for: ExecutionForSelections = Depends(get_execution_for_selections),
    runtime: ExperimentRuntime = Depends(get_experiment_runtime),
    stores_used: tuple[StoreProvenance, ...] = Depends(get_stores_used),
    generation_settings: GenerationSettingsService = Depends(get_generation_settings_service),
    approaches: PromptLibraryService = Depends(get_prompt_library),
    evaluators: EvaluatorLibraryService = Depends(get_evaluator_library),
) -> ExperimentExecution:
    with planning_errors_to_http():
        return plan_experiment_execution(
            request,
            execution_for,
            runtime,
            stores_used,
            resolve_approach=approaches.resolve,
            resolve_evaluators=evaluators.resolve,
            default_temperatures=generation_settings.default_temperatures(),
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

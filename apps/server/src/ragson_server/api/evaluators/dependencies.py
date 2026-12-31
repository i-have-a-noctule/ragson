from functools import partial

from fastapi import Depends

from ragson_sdk.evaluation.base import CustomEvaluator
from ragson_server.api.dependencies import provider_selection_errors_to_http
from ragson_server.application.evaluators.service import EvaluatorLibraryService
from ragson_server.application.evaluators.trial import EvaluatorTrialService
from ragson_server.application.jobs.registry import JobRegistry
from ragson_server.application.jobs.schemas import Experiment
from ragson_server.application.jobs.service import load_experiment_to_audit
from ragson_server.application.judge_prompts.service import JudgePromptService
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.composition import (
    get_app_database,
    get_custom_evaluator,
    get_experiment_store,
    get_experiments_registry,
    get_provider_selection_resolver,
)
from ragson_server.infrastructure.app_database.base import AppDatabase, ExperimentStore


def get_evaluator_library(
    app_database: AppDatabase = Depends(get_app_database),
) -> EvaluatorLibraryService:
    return EvaluatorLibraryService(store=app_database.evaluators)


def get_judge_prompts(
    app_database: AppDatabase = Depends(get_app_database),
) -> JudgePromptService:
    return JudgePromptService(store=app_database.judge_prompts)


async def get_default_custom_evaluator(
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
) -> CustomEvaluator | None:
    with provider_selection_errors_to_http():
        return await get_custom_evaluator(await resolver.resolve_decision(None))


def get_evaluator_trial(
    custom_evaluator: CustomEvaluator | None = Depends(get_default_custom_evaluator),
    experiments_registry: JobRegistry[Experiment] = Depends(get_experiments_registry),
    store: ExperimentStore = Depends(get_experiment_store),
) -> EvaluatorTrialService:
    return EvaluatorTrialService(
        custom_evaluator=custom_evaluator,
        load_answer=partial(load_experiment_to_audit, experiments_registry, store),
    )

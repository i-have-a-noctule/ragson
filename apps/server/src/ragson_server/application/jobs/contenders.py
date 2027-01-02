from collections.abc import Iterable

from ragson_sdk.answering.schemas import AnswerApproach
from ragson_sdk.core.schemas import DEFAULT_INDEX_ID
from ragson_sdk.evaluation.schemas import JudgePrompt, ScoringSwitches
from ragson_sdk.strategies.catalog import STRATEGY_CLASSES
from ragson_sdk.strategies.rag_strategies.just_grep import JustGrepRAGStrategy
from ragson_sdk.strategies.schemas import (
    ContextDeliveryName,
    ProviderProvenance,
    RankedRetrievalParameters,
    StrategyName,
)
from ragson_server.application.evaluation.custom_scoring import CustomScoring
from ragson_server.application.evaluators.schemas import StoredEvaluator
from ragson_server.application.infrastructure.schemas import StoreProvenance
from ragson_server.application.jobs.errors import (
    ContenderCannotCallToolsError,
    CustomEvaluatorsNeedDecisionModelError,
    ExperimentNotResumableError,
)
from ragson_server.application.jobs.runtime import ConnectionGates
from ragson_server.application.jobs.schemas import (
    ApproachResolver,
    BatchExecution,
    Contender,
    ContenderExecution,
    ContenderRequest,
    EvaluatorResolver,
    ExecutionForSelections,
    Experiment,
    ExperimentExecution,
    ExperimentRequest,
)
from ragson_server.application.providers.model_listing import tool_calling_support
from ragson_server.application.providers.role_schemas import ProviderRole, ProviderSelections
from ragson_server.application.providers.schemas import DefaultTemperatures
from ragson_server.application.strategies.temperatures import (
    applied_temperatures,
    with_default_temperatures,
)
from ragson_server.infrastructure.catalogs.schemas import ProviderType

# A re-score asks only the judge and the model of the context similarity.
SCORING_ROLES = frozenset({ProviderRole.DECISION, ProviderRole.EMBEDDING})


def merged_selections(
    shared: ProviderSelections, overrides: ProviderSelections
) -> ProviderSelections:
    return ProviderSelections(
        llm=overrides.llm or shared.llm,
        judge_llm=overrides.judge_llm or shared.judge_llm,
        enrichment_llm=overrides.enrichment_llm or shared.enrichment_llm,
        embedding=overrides.embedding or shared.embedding,
        decision=overrides.decision or shared.decision,
        routing_decision=overrides.routing_decision or shared.routing_decision,
        rerank_decision=overrides.rerank_decision or shared.rerank_decision,
        rerank=overrides.rerank or shared.rerank,
    )


def _contender(
    request: ContenderRequest,
    selections: ProviderSelections,
    execution: BatchExecution,
    default_temperatures: DefaultTemperatures,
    answer_approach: AnswerApproach,
) -> Contender:
    parameters = with_default_temperatures(request.parameters, default_temperatures)
    return Contender(
        contender_id=request.contender_id,
        name=request.name,
        strategy=request.strategy,
        index_id=request.index_id if uses_index(request.strategy) else DEFAULT_INDEX_ID,
        parameters=parameters,
        temperatures=applied_temperatures(
            parameters.parameters_of(request.strategy), execution.components
        ),
        query_enrichment=request.query_enrichment,
        provider_selections=selections,
        providers_used=list(execution.components.provenance),
        vector_store_connection_id=execution.components.vector_store_connection_id,
        vector_store=execution.vector_store,
        answer_approach=answer_approach,
    )


async def plan_experiment_execution(
    request: ExperimentRequest,
    execution_for: ExecutionForSelections,
    connection_gates: ConnectionGates,
    stores_used: tuple[StoreProvenance, ...] = (),
    *,
    resolve_approach: ApproachResolver,
    resolve_evaluators: EvaluatorResolver,
    default_temperatures: DefaultTemperatures = DefaultTemperatures(),
    judge_prompts: tuple[JudgePrompt, ...] = (),
) -> ExperimentExecution:
    shared_execution = await execution_for(request.providers, None)
    custom_scoring = custom_scoring_for(
        await resolve_evaluators(request.evaluators), shared_execution
    )
    active_store = shared_execution.components.vector_store_connection_id
    executions_by_key = {(request.providers.model_dump_json(), active_store): shared_execution}
    contender_executions: list[ContenderExecution] = []
    for contender_request in request.contenders:
        selections = merged_selections(request.providers, contender_request.providers)
        store = contender_request.vector_store_connection_id or active_store
        execution_key = (selections.model_dump_json(), store)
        if execution_key not in executions_by_key:
            executions_by_key[execution_key] = await execution_for(selections, store)
        execution = executions_by_key[execution_key]
        contender_executions.append(
            ContenderExecution(
                contender=_contender(
                    contender_request,
                    selections,
                    execution,
                    default_temperatures,
                    await resolve_approach(contender_request.answer_approach),
                ),
                components=execution.components,
            )
        )
    tuning_overrides = {
        "max_concurrent_runs": request.max_concurrent_runs,
        "provider_max_attempts": request.provider_max_attempts,
    }
    execution_tuning = shared_execution.execution_tuning.model_copy(
        update={name: value for name, value in tuning_overrides.items() if value is not None}
    )
    return ExperimentExecution(
        strategy_factory=shared_execution.strategy_factory,
        evaluator=shared_execution.evaluator,
        tracing=shared_execution.tracing,
        correctness_judge_configured=_judges_correctness(shared_execution, request.scoring),
        execution_tuning=execution_tuning,
        provider_selections=request.providers,
        contenders=tuple(contender_executions),
        connection_gates=connection_gates,
        stores_used=stores_used,
        custom_scoring=custom_scoring,
        scoring=request.scoring,
        judge_prompts=judge_prompts if request.scoring.judge else (),
    )


def _judges_correctness(shared_execution: BatchExecution, scoring: ScoringSwitches) -> bool:
    return shared_execution.correctness_judge_configured and scoring.judge


def custom_scoring_for(
    evaluators: tuple[StoredEvaluator, ...], shared_execution: BatchExecution
) -> CustomScoring:
    lacks_decision_model = bool(evaluators) and shared_execution.custom_evaluator is None
    if lacks_decision_model:
        raise CustomEvaluatorsNeedDecisionModelError()
    return CustomScoring(evaluators=evaluators, custom_evaluator=shared_execution.custom_evaluator)


def uses_index(strategy: StrategyName) -> bool:
    return STRATEGY_CLASSES[strategy].uses_index


def answers_through_tools(contender: Contender) -> bool:
    parameters = contender.parameters.parameters_of(contender.strategy)
    answers_with_search_tool = (
        isinstance(parameters, RankedRetrievalParameters)
        and parameters.context_delivery is ContextDeliveryName.SEARCH_TOOL
    )
    return contender.strategy == JustGrepRAGStrategy.name or answers_with_search_tool


def ensure_tool_calling(contenders: Iterable[Contender]) -> None:
    """A contender that answers through tools needs a model that can call tools.

    Just grep loops over tool calls, and a ranked architecture in tool mode searches through one.
    """
    for contender in contenders:
        if not answers_through_tools(contender):
            continue
        answer_model = next(
            (
                provenance
                for provenance in contender.providers_used
                if provenance.role == ProviderRole.LLM
            ),
            None,
        )
        if answer_model is None:
            continue
        cannot_call_tools = (
            tool_calling_support(ProviderType(answer_model.provider_type), answer_model.model)
            is False
        )
        if cannot_call_tools:
            raise ContenderCannotCallToolsError(
                contender_name=contender_name(contender),
                model=answer_model.model,
                can_inject_passages=contender.strategy != JustGrepRAGStrategy.name,
            )


def plan_rescore_execution(
    experiment: Experiment,
    shared_execution: BatchExecution,
    connection_gates: ConnectionGates,
    *,
    evaluators: tuple[StoredEvaluator, ...],
    scoring: ScoringSwitches,
    judge_prompts: tuple[JudgePrompt, ...],
) -> ExperimentExecution:
    return ExperimentExecution(
        strategy_factory=shared_execution.strategy_factory,
        evaluator=shared_execution.evaluator,
        tracing=shared_execution.tracing,
        correctness_judge_configured=_judges_correctness(shared_execution, scoring),
        execution_tuning=experiment.execution_tuning,
        provider_selections=experiment.provider_selections,
        contenders=(),
        connection_gates=connection_gates,
        custom_scoring=custom_scoring_for(evaluators, shared_execution),
        scoring=scoring,
        judge_prompts=judge_prompts if scoring.judge else (),
        scoring_connection_ids=tuple(
            provenance.connection_id
            for provenance in shared_execution.components.provenance
            if provenance.role in SCORING_ROLES
        ),
    )


async def plan_resume_execution(
    experiment: Experiment,
    execution_for: ExecutionForSelections,
    connection_gates: ConnectionGates,
) -> ExperimentExecution:
    """The same setup again, or a refusal: another model in one column is a false comparison."""
    shared_execution = await execution_for(experiment.provider_selections, None)
    _ensure_same_judge(experiment, shared_execution)
    contender_executions: list[ContenderExecution] = []
    for contender in experiment.contenders:
        execution = await execution_for(
            contender.provider_selections, contender.vector_store_connection_id
        )
        _ensure_same_models(experiment, contender, execution)
        contender_executions.append(
            ContenderExecution(contender=contender, components=execution.components)
        )
    return ExperimentExecution(
        strategy_factory=shared_execution.strategy_factory,
        evaluator=shared_execution.evaluator,
        tracing=shared_execution.tracing,
        correctness_judge_configured=experiment.correctness_judge_configured,
        execution_tuning=experiment.execution_tuning,
        provider_selections=experiment.provider_selections,
        contenders=tuple(contender_executions),
        connection_gates=connection_gates,
        stores_used=tuple(experiment.stores_used),
        custom_scoring=custom_scoring_for(tuple(experiment.evaluators), shared_execution),
        scoring=experiment.scoring,
        judge_prompts=tuple(experiment.judge_prompts),
    )


def _ensure_same_models(
    experiment: Experiment, contender: Contender, execution: BatchExecution
) -> None:
    recorded = _models_by_role(contender.providers_used)
    current = _models_by_role(execution.components.provenance)
    changed_roles = sorted(
        role for role in recorded.keys() | current.keys() if recorded.get(role) != current.get(role)
    )
    if changed_roles:
        raise ExperimentNotResumableError(
            experiment_id=experiment.experiment_id,
            reason=(
                f"{contender_name(contender)} started with another model for "
                f"{', '.join(changed_roles)}; choose that model again first"
            ),
        )


def _models_by_role(providers_used: Iterable[ProviderProvenance]) -> dict[str, tuple[str, str]]:
    """The judge is left out: a re-score can change it, and it has its own check."""
    return {
        provenance.role: (provenance.connection_id, provenance.model)
        for provenance in providers_used
        if provenance.role != ProviderRole.DECISION
    }


def _ensure_same_judge(experiment: Experiment, shared_execution: BatchExecution) -> None:
    judges_now = _judges_correctness(shared_execution, experiment.scoring)
    if not judges_now and not experiment.correctness_judge_configured and not experiment.evaluators:
        return
    judge_now = shared_execution.evaluator.judge_identity_for(experiment.judge_prompts)
    recorded = experiment.judge
    if recorded is None and _has_judged_answers(experiment):
        raise ExperimentNotResumableError(
            experiment_id=experiment.experiment_id,
            reason="it does not record the judge of its answers; re-score it first",
        )
    is_same_judge = recorded is None or (
        judge_now is not None
        and (judge_now.model_name, judge_now.prompt_version)
        == (recorded.model, recorded.prompt_version)
    )
    if not is_same_judge or judges_now != experiment.correctness_judge_configured:
        raise ExperimentNotResumableError(
            experiment_id=experiment.experiment_id,
            reason="the judge is not the one that scored its answers; choose that one again first",
        )


def _has_judged_answers(experiment: Experiment) -> bool:
    return any(
        run.evaluation is not None
        and (run.evaluation.judge_usage is not None or run.evaluation.custom_usage is not None)
        for case_result in experiment.cases
        for run in case_result.runs
    )


def providers_used_by(contenders: Iterable[Contender]) -> list[ProviderProvenance]:
    return list(
        dict.fromkeys(
            provenance for contender in contenders for provenance in contender.providers_used
        )
    )


def unique_strategies(contenders: Iterable[Contender]) -> tuple[StrategyName, ...]:
    return tuple(dict.fromkeys(contender.strategy for contender in contenders))


def contender_name(contender: Contender) -> str:
    if contender.name:
        return contender.name
    label = STRATEGY_CLASSES[contender.strategy].label
    return f"{label} · {contender.index_id}" if uses_index(contender.strategy) else label


def contender_names(contenders: Iterable[Contender]) -> tuple[str, ...]:
    return tuple(contender_name(contender) for contender in contenders)


def runs_the_same_configuration(contender: Contender, candidate: Contender) -> bool:
    return (
        candidate.parameters.parameters_of(candidate.strategy)
        == contender.parameters.parameters_of(contender.strategy)
        and candidate.query_enrichment == contender.query_enrichment
        and candidate.provider_selections == contender.provider_selections
        and approach_text_of(candidate) == approach_text_of(contender)
    )


def approach_text_of(contender: Contender) -> str:
    """The approach a contender ran with; one saved before approaches ran Direct, which is empty."""
    return contender.answer_approach.text if contender.answer_approach else ""


def matching_baseline_contender(
    contender: Contender, baseline_contenders: Iterable[Contender]
) -> Contender | None:
    searches_index = uses_index(contender.strategy)
    same_strategy_and_index = [
        candidate
        for candidate in baseline_contenders
        if candidate.strategy == contender.strategy
        and (not searches_index or candidate.index_id == contender.index_id)
    ]
    exact_match = next(
        (
            candidate
            for candidate in same_strategy_and_index
            if runs_the_same_configuration(contender, candidate)
        ),
        None,
    )
    return exact_match or next(iter(same_strategy_and_index), None)

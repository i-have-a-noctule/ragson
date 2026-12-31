from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status

from ragson_sdk.evaluation.evaluators.answer_evaluator import AnswerEvaluator
from ragson_sdk.query_enrichment.catalog import enrichment_catalog
from ragson_sdk.query_enrichment.errors import EnrichmentOutputError
from ragson_sdk.query_enrichment.schemas import EnrichmentTechniqueCatalog
from ragson_sdk.strategies.catalog import strategy_catalog
from ragson_sdk.strategies.errors import StrategyUnavailableError, UnknownStrategyError
from ragson_sdk.strategies.schemas import RAGResult, StrategyParameterCatalog
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.api.dependencies import (
    CONFLICTING_EXECUTION_ERRORS,
    UPSTREAM_PROVIDER_ERRORS,
    ensure_entity_graph_ready_or_http,
    ensure_knowledge_base_files_ready_or_http,
    ensure_knowledge_bases_ready_or_http,
    ensure_query_enrichment_possible_or_http,
    ensure_rescore_selectable_or_http,
    ensure_strategy_available_or_http,
)
from ragson_server.api.rag.dependencies import get_execution_components, get_execution_evaluator
from ragson_server.api.rag.schemas import ExecuteQueryRequest
from ragson_server.application.entity_graphs.service import EntityGraphs
from ragson_server.application.execution.service import execute_query
from ragson_server.application.infrastructure.resolution import InfrastructureResolver
from ragson_server.application.jobs.contenders import uses_index
from ragson_server.application.jobs.post_execution import score_single_execution
from ragson_server.application.providers.generation_settings import GenerationSettingsService
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.application.providers.role_schemas import ProviderRole
from ragson_server.application.strategies.factory import StrategyFactory
from ragson_server.application.strategies.schemas import StrategyComponents
from ragson_server.application.strategies.temperatures import (
    catalog_with_default_temperatures,
    with_default_temperatures,
)
from ragson_server.application.strategies.unavailable_reasons import (
    REQUIREMENT_UNAVAILABLE_REASONS,
    ROUTING_NEEDS_DECISION_MODEL_REASON,
)
from ragson_server.composition import (
    get_entity_graphs,
    get_generation_settings_service,
    get_infrastructure_resolver,
    get_provider_selection_resolver,
    get_settings,
    get_strategy_factory,
    get_tracing,
)
from ragson_server.config import Settings

router = APIRouter(prefix="/rag", tags=["rag"])


@router.get("/strategies/parameters", response_model=list[StrategyParameterCatalog])
async def get_strategy_parameters(
    resolver: InfrastructureResolver = Depends(get_infrastructure_resolver),
    providers: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
    generation_settings: GenerationSettingsService = Depends(get_generation_settings_service),
) -> list[StrategyParameterCatalog]:
    satisfied_requirements = await resolver.satisfied_strategy_requirements(
        has_default_reranker=await providers.has_default_reranker()
    )
    return catalog_with_default_temperatures(
        strategy_catalog(
            satisfied_requirements=satisfied_requirements,
            requirement_reasons=REQUIREMENT_UNAVAILABLE_REASONS,
        ),
        await generation_settings.default_temperatures(),
    )


@router.get("/query-enrichment", response_model=list[EnrichmentTechniqueCatalog])
async def get_query_enrichment_catalog(
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
) -> list[EnrichmentTechniqueCatalog]:
    return enrichment_catalog(
        decision_model_available=await resolver.has_default_decision_model(
            ProviderRole.ROUTING_DECISION
        ),
        missing_decision_model_reason=ROUTING_NEEDS_DECISION_MODEL_REASON,
    )


@router.post("/execute", response_model=RAGResult)
async def execute_rag(
    request: ExecuteQueryRequest,
    background_tasks: BackgroundTasks,
    settings: Settings = Depends(get_settings),
    components: StrategyComponents = Depends(get_execution_components),
    evaluator: AnswerEvaluator = Depends(get_execution_evaluator),
    strategy_factory: StrategyFactory = Depends(get_strategy_factory),
    tracing: TracingRuntime = Depends(get_tracing),
    generation_settings: GenerationSettingsService = Depends(get_generation_settings_service),
    entity_graphs: EntityGraphs = Depends(get_entity_graphs),
) -> RAGResult:
    query = request.rag_query.model_copy(
        update={
            "parameters": with_default_temperatures(
                request.parameters, await generation_settings.default_temperatures()
            )
        }
    )
    ensure_strategy_available_or_http(query.strategy, query.parameters, components)
    ensure_query_enrichment_possible_or_http(query.strategy, query.query_enrichment, components)
    if uses_index(query.strategy):
        await ensure_knowledge_bases_ready_or_http(
            query.knowledge_base_ids,
            settings,
            components.vector_store,
            components.lexical_store,
            components.embedding_model.model_name,
            [query.index_id],
            vector_store_connection_id=components.vector_store_connection_id,
        )
    else:
        await ensure_knowledge_base_files_ready_or_http(query.knowledge_base_ids, settings)
    await ensure_rescore_selectable_or_http(
        query.strategy, query.parameters, components, query.knowledge_base_ids, query.index_id
    )
    await ensure_entity_graph_ready_or_http(
        query.strategy, components, query.knowledge_base_ids, query.index_id, entity_graphs
    )
    try:
        result = await execute_query(
            query,
            strategy=await strategy_factory.build(query, components),
            provenance=components.provenance,
            tracing=tracing,
        )
    except UnknownStrategyError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=f"unknown strategy: {query.strategy}"
        ) from error
    except (*CONFLICTING_EXECUTION_ERRORS, StrategyUnavailableError) as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except (*UPSTREAM_PROVIDER_ERRORS, EnrichmentOutputError) as error:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(error)) from error
    if tracing.records_scores:
        background_tasks.add_task(score_single_execution, result, evaluator)
    return result

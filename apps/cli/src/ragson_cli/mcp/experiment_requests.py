from pydantic import JsonValue

from ragson_cli.mcp.schemas.evaluators import EvaluatorChoice
from ragson_cli.mcp.schemas.experiments import ContenderInput, ExperimentInput


def experiment_request_body(
    experiment: ExperimentInput, evaluators: list[EvaluatorChoice]
) -> dict[str, JsonValue]:
    body: dict[str, JsonValue] = {
        "name": experiment.name,
        "knowledge_base_id": experiment.knowledge_base_id,
        "testset_id": experiment.testset_id,
        "contenders": [_contender_body(contender) for contender in experiment.contenders],
        "baseline_contender_id": experiment.baseline_contender_id
        or experiment.contenders[0].contender_id,
    }
    if experiment.judge_model is not None:
        body["providers"] = {"decision": experiment.judge_model.model_dump()}
    if experiment.case_ids is not None:
        body["case_ids"] = list(experiment.case_ids)
    if experiment.max_concurrent_runs is not None:
        body["max_concurrent_runs"] = experiment.max_concurrent_runs
    if evaluators:
        body["evaluators"] = [evaluator.model_dump() for evaluator in evaluators]
    return body


def _contender_body(contender: ContenderInput) -> dict[str, JsonValue]:
    body: dict[str, JsonValue] = {
        "contender_id": contender.contender_id,
        "strategy": contender.strategy,
        "index_id": contender.index_id,
        "parameters": {contender.strategy: contender.parameters} if contender.parameters else {},
        "query_enrichment": dict(contender.query_enrichment),
        "providers": contender.models.model_dump(exclude_none=True),
    }
    if contender.name:
        body["name"] = contender.name
    if contender.vector_store_connection_id:
        body["vector_store_connection_id"] = contender.vector_store_connection_id
    if contender.concept_filter is not None:
        body["concept_filter"] = contender.concept_filter.model_dump()
    return body

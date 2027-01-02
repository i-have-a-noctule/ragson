from typing import Annotated

from fastmcp import Context, FastMCP
from pydantic import Field, JsonValue

from ragson_cli.mcp.annotations import READ_ONLY
from ragson_cli.mcp.audit_views import audit_stage_view
from ragson_cli.mcp.experiment_views import PASSAGE_CHARACTERS
from ragson_cli.mcp.schemas.experiments import ContenderModels, PassageView, StrategyName
from ragson_cli.mcp.schemas.query import QueryAnswer, QueryResultView
from ragson_cli.mcp.services import services_of
from ragson_cli.mcp.tool_errors import api_errors_to_tool_errors


async def ask_question(
    question: Annotated[str, Field(min_length=1)],
    knowledge_base_id: Annotated[str, Field(min_length=1)],
    strategy: StrategyName,
    ctx: Context,
    index_id: str = "default",
    parameters: dict[str, JsonValue] | None = None,
    query_enrichment: dict[str, dict[str, JsonValue]] | None = None,
    models: ContenderModels | None = None,
) -> QueryAnswer:
    """Answer one question with one architecture, to try a configuration before an experiment.

    Nothing is saved. Returns the answer, the passages, the latency of each stage, the cost and
    the stages: what each step searched, ranked, dropped and sent to the answer model.
    """
    services = services_of(ctx)
    body: dict[str, JsonValue] = {
        "query": question,
        "strategy": strategy,
        "knowledge_base_ids": [knowledge_base_id],
        "index_id": index_id,
        "parameters": {strategy: parameters} if parameters else {},
        "query_enrichment": dict(query_enrichment or {}),
        "providers": models.model_dump(exclude_none=True) if models else {},
    }
    with api_errors_to_tool_errors():
        answer = QueryResultView.model_validate(await services.api.post("/rag/execute", json=body))
    return _answer_of(answer)


def _answer_of(result: QueryResultView) -> QueryAnswer:
    return QueryAnswer(
        answer=result.answer,
        passages=[
            PassageView(
                source_path=chunk.concept_path,
                heading_path=chunk.heading_path,
                score=chunk.score,
                text=chunk.text[:PASSAGE_CHARACTERS],
                truncated=len(chunk.text) > PASSAGE_CHARACTERS,
            )
            for chunk in result.chunks
        ],
        latency_ms=result.latency_ms,
        stage_latency_ms=result.latency_breakdown,
        cost_usd=result.token_usage.cost_usd,
        cost_is_estimated=result.token_usage.cost_is_estimated,
        model=result.model,
        enrichment=result.enrichment,
        stages=[audit_stage_view(stage) for stage in result.audit],
    )


def register_query_tools(mcp: FastMCP) -> None:
    mcp.tool(ask_question, annotations=READ_ONLY)

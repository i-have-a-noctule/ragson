from typing import Annotated

from fastmcp import Context, FastMCP
from pydantic import Field

from ragson_agent.mcp.annotations import CHANGES
from ragson_agent.mcp.payloads import segment
from ragson_agent.mcp.schemas.evaluators import EvaluatorEntryView, EvaluatorInput, EvaluatorReport
from ragson_agent.mcp.services import services_of
from ragson_agent.mcp.tool_errors import api_errors_to_tool_errors


async def save_evaluator(
    evaluator: EvaluatorInput,
    ctx: Context,
    evaluator_id: Annotated[
        str | None,
        Field(description="Leave it out to create; pass a saved id (evl_...) to update."),
    ] = None,
) -> EvaluatorReport:
    """Create or update a custom evaluator that scores every answer of an experiment.

    The decision model reads the instruction, with the case data in its placeholders, and
    returns the probability that the pass criterion holds. Built-in evaluators can not be
    changed. A score is evidence: the verdict of an experiment stays on correctness.
    """
    services = services_of(ctx)
    body = evaluator.model_dump()
    with api_errors_to_tool_errors():
        if evaluator_id is None:
            payload = await services.api.post("/evaluators", json=body)
        else:
            payload = await services.api.put(f"/evaluators/{segment(evaluator_id)}", json=body)
    entry = EvaluatorEntryView.model_validate(payload)
    return EvaluatorReport(
        evaluator_id=entry.evaluator_id,
        source=entry.source,
        name=entry.name,
        version=entry.version,
        ui_url=services.urls.evaluator(entry.evaluator_id),
        next_step=(
            "Pass its id in evaluator_ids of create_experiment, or of rescore_experiment for "
            "a finished experiment."
        ),
    )


def register_evaluator_tools(mcp: FastMCP) -> None:
    mcp.tool(save_evaluator, annotations=CHANGES)

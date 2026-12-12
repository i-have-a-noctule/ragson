from ragson_agent.api_client import RagsonApi
from ragson_agent.mcp.errors import UnknownEvaluatorError
from ragson_agent.mcp.schemas.evaluators import (
    EvaluatorChoice,
    EvaluatorListView,
    EvaluatorSource,
)


async def evaluator_choices(api: RagsonApi, evaluator_ids: list[str]) -> list[EvaluatorChoice]:
    """The choice the server expects for each evaluator id: its source and its id."""
    if not evaluator_ids:
        return []
    listing = EvaluatorListView.model_validate(await api.get("/evaluators"))
    sources: dict[str, EvaluatorSource] = {
        entry.evaluator_id: entry.source for entry in listing.evaluators
    }
    unknown = [evaluator_id for evaluator_id in evaluator_ids if evaluator_id not in sources]
    if unknown:
        raise UnknownEvaluatorError(evaluator_ids=unknown, known_ids=sorted(sources))
    return [
        EvaluatorChoice(source=sources[evaluator_id], evaluator_id=evaluator_id)
        for evaluator_id in evaluator_ids
    ]

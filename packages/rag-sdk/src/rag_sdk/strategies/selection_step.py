from collections.abc import Sequence

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.selection.base import ContextSelector
from rag_sdk.selection.schemas import SelectionRequest, SelectionResult
from rag_sdk.strategies.run import StrategyRun
from rag_sdk.strategies.schemas import ContextSelection

SELECTION_STEP_NAME = "select.context"


def select_context(
    selectors: Sequence[ContextSelector], passages: Sequence[RetrievedChunk], top_k: int
) -> ContextSelection:
    """Runs each selector on what the one before it kept, then cuts the survivors to top_k."""
    remaining = tuple(passages)
    selection_results: list[SelectionResult] = []
    for selector in selectors:
        selection_result = selector.select(SelectionRequest(passages=remaining))
        selection_results.append(selection_result)
        remaining = selection_result.kept
    return ContextSelection(passages=remaining[:top_k], results=tuple(selection_results))


def record_selection(run: StrategyRun, selection: ContextSelection) -> None:
    if not selection.results:
        return
    run.step(
        SELECTION_STEP_NAME,
        {
            "selectors": [
                {
                    "selector": result.selector.value,
                    "kept": len(result.kept),
                    "dropped": result.dropped,
                }
                for result in selection.results
            ],
            "selected": len(selection.passages),
        },
    )

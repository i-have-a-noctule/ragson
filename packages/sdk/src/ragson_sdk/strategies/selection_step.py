from collections.abc import Sequence

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.selection.base import ContextSelector
from ragson_sdk.selection.schemas import SelectionRequest, SelectionResult
from ragson_sdk.strategies.audit import selection_drops
from ragson_sdk.strategies.run import StrategyRun
from ragson_sdk.strategies.schemas import ContextSelection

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
    return ContextSelection(
        passages=remaining[:top_k],
        results=tuple(selection_results),
        cut_by_top_k=remaining[top_k:],
    )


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
    run.audit_ranked_stage(
        "select", selection.passages, kept=selection.passages, dropped=selection_drops(selection)
    )

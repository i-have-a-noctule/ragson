from collections.abc import Sequence

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.selection.base import ContextSelector
from ragson_sdk.selection.parent_expansion import with_parent_text
from ragson_sdk.selection.schemas import SelectionRequest, SelectionResult
from ragson_sdk.strategies.audit import selection_drops
from ragson_sdk.strategies.run import StrategyRun
from ragson_sdk.strategies.schemas import ContextSelection

SELECTION_STEP_NAME = "select.context"


def select_context(
    selectors: Sequence[ContextSelector], passages: Sequence[RetrievedChunk], top_k: int
) -> ContextSelection:
    """Runs the selectors, gives each survivor its parent text, then cuts to top_k."""
    remaining = tuple(passages)
    selection_results: list[SelectionResult] = []
    for selector in selectors:
        selection_result = selector.select(SelectionRequest(passages=remaining))
        selection_results.append(selection_result)
        remaining = selection_result.kept
    expansion = with_parent_text(remaining)
    return ContextSelection(
        passages=expansion.passages[:top_k],
        results=tuple(selection_results),
        cut_by_top_k=expansion.passages[top_k:],
        same_parent=expansion.same_parent,
    )


def record_selection(run: StrategyRun, selection: ContextSelection) -> None:
    reads_parents = any(passage.signals.matched_text for passage in selection.passages)
    if not selection.results and not reads_parents:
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
            "same_parent": len(selection.same_parent),
            "selected": len(selection.passages),
        },
    )
    run.audit_ranked_stage(
        "select", selection.passages, kept=selection.passages, dropped=selection_drops(selection)
    )

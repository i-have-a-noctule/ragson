from collections.abc import Sequence

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.selection.base import ContextSelector
from ragson_sdk.selection.diversity import PassageDiversifier
from ragson_sdk.selection.parent_expansion import with_parent_text
from ragson_sdk.selection.schemas import SelectionRequest, SelectionResult
from ragson_sdk.strategies.audit import selection_drops
from ragson_sdk.strategies.run import StrategyRun
from ragson_sdk.strategies.schemas import ContextSelection

SELECTION_STEP_NAME = "select.context"
DIVERSITY_STEP_NAME = "select.diversity"


async def select_context(
    selectors: Sequence[ContextSelector],
    passages: Sequence[RetrievedChunk],
    top_k: int,
    diversifier: PassageDiversifier | None = None,
) -> ContextSelection:
    """Runs the selectors, orders the survivors, gives each its parent text, then cuts to top_k."""
    remaining = tuple(passages)
    selection_results: list[SelectionResult] = []
    for selector in selectors:
        selection_result = selector.select(SelectionRequest(passages=remaining))
        selection_results.append(selection_result)
        remaining = selection_result.kept
    diversified = await diversifier.diversified(remaining) if diversifier is not None else ()
    expansion = with_parent_text(diversified or remaining)
    return ContextSelection(
        passages=expansion.passages[:top_k],
        results=tuple(selection_results),
        cut_by_top_k=expansion.passages[top_k:],
        same_parent=expansion.same_parent,
        diversified=diversified,
    )


def record_selection(run: StrategyRun, selection: ContextSelection) -> None:
    if selection.diversified:
        run.step(DIVERSITY_STEP_NAME, _selection_details(selection))
        audited_passages = selection.diversified
    elif selection.results or _reads_parents(selection):
        run.step(SELECTION_STEP_NAME, _selection_details(selection))
        audited_passages = selection.passages
    else:
        return
    run.audit_ranked_stage(
        "select", audited_passages, kept=selection.passages, dropped=selection_drops(selection)
    )


def _reads_parents(selection: ContextSelection) -> bool:
    return any(passage.signals.matched_text for passage in selection.passages)


def _selection_details(selection: ContextSelection) -> JsonObject:
    return {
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
    }

"""What the strategy catalog tells people about the tools of the model.

Catches:
- a tool that shows as ready when no graph store can serve it
- a tool that shows as off when its graph store is there
"""

import pytest

from ragson_sdk.strategies.catalog import strategy_catalog
from ragson_sdk.strategies.schemas import StrategyRequirement

NO_GRAPH_STORE = "no graph store"


@pytest.mark.parametrize(
    ("satisfied_requirements", "expected_reason"),
    [
        (frozenset[StrategyRequirement](), NO_GRAPH_STORE),
        (frozenset({StrategyRequirement.GRAPH_STORE}), None),
    ],
)
def test_follow_links_says_why_it_is_off(
    satisfied_requirements: frozenset[StrategyRequirement], expected_reason: str | None
):
    catalog = strategy_catalog(
        satisfied_requirements=satisfied_requirements,
        requirement_reasons=dict.fromkeys(StrategyRequirement, NO_GRAPH_STORE),
    )

    reasons = {
        tool.name: tool.unavailable_reason
        for entry in catalog
        if entry.strategy == "just_grep"
        for tool in entry.agent_tools
    }
    assert reasons == {
        "grep": None,
        "glob": None,
        "read_file": None,
        "read_document": None,
        "query_table": None,
        "follow_links": expected_reason,
    }

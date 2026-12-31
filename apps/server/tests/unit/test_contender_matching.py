"""Which contender of an earlier experiment a contender is compared with.

Catches:
- a Just grep run that finds no earlier one, because the two saved an index that neither searched
- a contender compared with one that searched another index
"""

import pytest

from ragson_sdk.strategies.schemas import StrategyName, StrategyParameterSet
from ragson_server.application.jobs.contenders import matching_baseline_contender
from ragson_server.application.jobs.schemas import Contender
from ragson_server.application.providers.role_schemas import ProviderSelections


def contender(strategy: StrategyName, index_id: str) -> Contender:
    return Contender(
        contender_id=index_id,
        strategy=strategy,
        index_id=index_id,
        parameters=StrategyParameterSet(),
        provider_selections=ProviderSelections(),
    )


@pytest.mark.parametrize(("strategy", "matched"), [("just_grep", "recursive"), ("simple", None)])
def test_only_a_contender_that_searches_an_index_needs_the_same_one(
    strategy: StrategyName, matched: str | None
):
    earlier = contender(strategy, "recursive")

    found = matching_baseline_contender(contender(strategy, "default"), [earlier])

    assert (found.index_id if found else None) == matched

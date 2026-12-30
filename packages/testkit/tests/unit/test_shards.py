"""The parts of a test run that CI divides between machines.

Catches:
- a test that no machine runs, so a defect passes the gate
- a part number that does not exist and runs no test in silence
"""

import pytest
from hypothesis import given
from hypothesis import strategies as st

from ragson_testkit.plugin import shard_of


@given(size=st.integers(0, 40), count=st.integers(1, 8))
def test_the_parts_together_hold_each_test_once(size: int, count: int):
    parts = [shard_of(range(size), f"{number}/{count}") for number in range(1, count + 1)]

    assert sorted(test for part in parts for test in part) == list(range(size))


@pytest.mark.parametrize("shard", ["0/3", "4/3"])
def test_a_part_that_does_not_exist_is_refused(shard: str):
    with pytest.raises(pytest.UsageError):
        shard_of(["test"], shard)

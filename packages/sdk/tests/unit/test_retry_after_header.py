"""The wait that a provider asks for in the Retry-After header.

Catches:
- a header in lower case that nobody reads, so the next paid call fails too
- a wait of hours that blocks an experiment
- a bad value that breaks the error of the provider
"""

import pytest
from hypothesis import given
from hypothesis import strategies as st

from ragson_sdk.core.retry_after import retry_after_seconds_from


@pytest.mark.parametrize(
    ("value", "seconds"),
    [
        ("2", 2.0),
        ("0", 0.0),
        ("1.5", 1.5),
        ("-3", 0.0),
        ("86400", 30.0),
        ("inf", None),
        ("nan", None),
        ("", None),
        ("Wed, 21 Oct 2026 07:28:00 GMT", None),
    ],
)
def test_the_wait_is_a_usable_number_of_seconds_or_nothing(value: str, seconds: float | None):
    assert retry_after_seconds_from({"Retry-After": value}) == seconds


def test_the_case_of_the_header_name_does_not_matter():
    assert retry_after_seconds_from({"RETRY-AFTER": "2"}) == 2.0
    assert retry_after_seconds_from({"retry-after": "2"}) == 2.0
    assert retry_after_seconds_from({"Content-Type": "2"}) is None


@given(value=st.text())
def test_no_header_value_raises_or_waits_longer_than_the_limit(value: str):
    seconds = retry_after_seconds_from({"Retry-After": value})

    assert seconds is None or 0 <= seconds <= 30

import random
from concurrent.futures import ThreadPoolExecutor
from contextvars import copy_context

import pytest

from ragson_sdk.core.backoff import (
    MAXIMUM_JITTER_SECONDS,
    backoff_seconds,
    rate_limit_backoff_seconds,
)
from ragson_sdk.core.call_attempts import CallAttempts, overridden_call_attempts

APP_DEFAULT_ATTEMPTS = 3


def test_an_override_applies_only_inside_its_block():
    call_attempts = CallAttempts.fixed(APP_DEFAULT_ATTEMPTS)

    with overridden_call_attempts(1):
        inside = call_attempts.current()
        with overridden_call_attempts(5):
            nested = call_attempts.current()
        after_nested = call_attempts.current()

    assert (inside, nested, after_nested) == (1, 5, 1)
    assert call_attempts.current() == APP_DEFAULT_ATTEMPTS


def test_the_default_is_read_at_call_time():
    saved_attempts = [2]
    call_attempts = CallAttempts(default=lambda: saved_attempts[0])

    first = call_attempts.current()
    saved_attempts[0] = 7

    assert (first, call_attempts.current()) == (2, 7)


def test_an_override_reaches_a_worker_thread_through_the_copied_context():
    call_attempts = CallAttempts.fixed(APP_DEFAULT_ATTEMPTS)

    with overridden_call_attempts(6), ThreadPoolExecutor(max_workers=1) as pool:
        in_worker = pool.submit(copy_context().run, call_attempts.current).result()

    assert in_worker == 6


@pytest.mark.parametrize(
    ("attempt", "expected_seconds"), [(1, 2), (2, 4), (3, 8), (4, 16), (5, 30), (6, 30)]
)
def test_a_rate_limit_waits_longer_up_to_thirty_seconds(attempt, expected_seconds):
    wait_seconds = rate_limit_backoff_seconds(attempt, random.Random(7))

    assert expected_seconds <= wait_seconds <= expected_seconds + MAXIMUM_JITTER_SECONDS


@pytest.mark.parametrize(("attempt", "expected_seconds"), [(1, 1), (2, 2), (3, 4), (4, 8), (5, 8)])
def test_other_transient_errors_keep_the_short_backoff(attempt, expected_seconds):
    wait_seconds = backoff_seconds(attempt, random.Random(7))

    assert expected_seconds <= wait_seconds <= expected_seconds + MAXIMUM_JITTER_SECONDS

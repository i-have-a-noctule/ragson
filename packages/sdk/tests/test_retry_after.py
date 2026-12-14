import pytest

from ragson_sdk.core.retry_after import retry_after_seconds_from


@pytest.mark.parametrize(
    ("headers", "expected_seconds"),
    [
        ({"Retry-After": "2.5"}, 2.5),
        ({"retry-after": "120"}, 30.0),
        ({"retry-after": "-4"}, 0.0),
        ({"retry-after": "Wed, 21 Oct 2026 07:28:00 GMT"}, None),
        ({}, None),
        ({"retry-after": "nan"}, None),
        ({"retry-after": "inf"}, None),
        ({"retry-after": "-infinity"}, None),
    ],
)
def test_retry_after_reads_seconds_and_caps_them(headers, expected_seconds):
    assert retry_after_seconds_from(headers) == expected_seconds

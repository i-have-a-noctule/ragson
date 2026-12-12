from types import SimpleNamespace

from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.integrations.litellm.language_model import cached_prompt_tokens


def test_cached_prompt_tokens_come_from_the_prompt_token_details():
    usage = SimpleNamespace(
        prompt_tokens=1200,
        completion_tokens=40,
        prompt_tokens_details=SimpleNamespace(cached_tokens=1024),
    )

    assert cached_prompt_tokens(usage) == 1024


def test_a_response_without_cache_details_has_no_cached_tokens():
    assert cached_prompt_tokens(SimpleNamespace(prompt_tokens=10, completion_tokens=2)) == 0
    assert cached_prompt_tokens(SimpleNamespace(prompt_tokens_details=None)) == 0
    assert cached_prompt_tokens(None) == 0


def test_cached_prompt_tokens_add_up():
    first = ModelUsage(prompt_tokens=1200, cached_prompt_tokens=1024)
    second = ModelUsage(prompt_tokens=300, cached_prompt_tokens=0)

    assert first.plus(second).cached_prompt_tokens == 1024

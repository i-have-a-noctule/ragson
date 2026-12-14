from types import SimpleNamespace

import pytest

from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.integrations.litellm.language_model import cached_prompt_tokens
from ragson_sdk.strategies.run import StrategyRun
from ragson_sdk.tracing.noop import NoopTracingRuntime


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


def test_calls_add_up_and_a_call_without_a_cost_makes_the_total_unknown():
    priced = ModelUsage(prompt_tokens=100, cost_usd=0.01, calls=1)
    unpriced_rerank = ModelUsage(calls=1)
    local = ModelUsage(cost_usd=0.0, calls=1)

    assert priced.plus(local) == ModelUsage(prompt_tokens=100, cost_usd=0.01, calls=2)
    assert priced.plus(unpriced_rerank).cost_usd is None
    assert priced.plus(unpriced_rerank).calls == 2


def test_a_run_counts_model_calls_not_usage_records():
    run = StrategyRun(tracing=NoopTracingRuntime())

    run.add_usage(ModelUsage(cost_usd=0.002, calls=1))
    run.add_usage(ModelUsage(prompt_tokens=20, cost_usd=0.001, calls=2))
    run.add_usage(ModelUsage())

    assert run.token_usage.model_calls == 3
    assert run.token_usage.cost_usd == pytest.approx(0.003)

import pytest

from ragson_sdk.integrations.litellm.model_catalog import (
    ModelCatalogEntry,
    known_model_ids,
    model_catalog_entry,
    tool_calling_support,
)
from ragson_sdk.integrations.litellm.runtime import get_litellm

COST_MAP = {
    "openrouter/vendor/tool-user": {
        "mode": "chat",
        "litellm_provider": "openrouter",
        "max_input_tokens": 128_000,
        "input_cost_per_token": 1e-6,
        "output_cost_per_token": 2e-6,
        "supports_function_calling": True,
    },
    "vendor/text-only": {"mode": "chat", "supports_function_calling": False},
    "sample_spec": "not an entry",
}


@pytest.fixture(autouse=True)
def cost_map(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_litellm(), "model_cost", COST_MAP)


def test_the_first_listed_id_gives_a_typed_entry():
    entry = model_catalog_entry(("openrouter/vendor/unknown", "openrouter/vendor/tool-user"))

    assert entry == ModelCatalogEntry(
        model_id="openrouter/vendor/tool-user",
        mode="chat",
        litellm_provider="openrouter",
        max_input_tokens=128_000,
        input_cost_per_token=1e-6,
        output_cost_per_token=2e-6,
        supports_function_calling=True,
    )
    assert model_catalog_entry(("vendor/unknown",)) is None


def test_tool_calling_support_reads_the_first_id_that_says():
    assert tool_calling_support(("openrouter/vendor/text-only", "vendor/text-only")) is False
    assert tool_calling_support(("openrouter/vendor/tool-user",)) is True
    assert tool_calling_support(("vendor/unknown",)) is None


def test_known_model_ids_skip_what_is_not_an_entry():
    assert known_model_ids() == ("openrouter/vendor/tool-user", "vendor/text-only")

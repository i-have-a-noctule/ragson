import pytest

import ragson_server.application.jobs.contenders as contenders_module
from ragson_sdk.answering.approaches import BUILT_IN_APPROACHES_BY_ID, DIRECT_APPROACH
from ragson_sdk.strategies.schemas import ProviderProvenance, StrategyName, StrategyParameterSet
from ragson_server.application.jobs.contenders import (
    ensure_tool_calling,
    matching_baseline_contender,
    merged_selections,
)
from ragson_server.application.jobs.errors import ContenderCannotCallToolsError
from ragson_server.application.jobs.schemas import Contender
from ragson_server.application.providers.role_schemas import ProviderSelection, ProviderSelections

SHARED_LLM = ProviderSelection(connection_id="builtin:fake", model="fake-chat")
OWN_LLM = ProviderSelection(connection_id="builtin:fake", model="other-chat")
SHARED_EMBEDDING = ProviderSelection(connection_id="builtin:fake", model="fake-embedding")
SHARED_JUDGE = ProviderSelection(connection_id="builtin:fake", model="fake-judge")


def make_contender(contender_id: str, *, top_k: int, llm: ProviderSelection) -> Contender:
    return Contender(
        contender_id=contender_id,
        strategy="simple",
        index_id="default",
        parameters=StrategyParameterSet.model_validate({"simple": {"top_k": top_k}}),
        provider_selections=ProviderSelections(llm=llm),
    )


def test_a_contender_override_replaces_only_the_roles_it_names():
    shared = ProviderSelections(llm=SHARED_LLM, embedding=SHARED_EMBEDDING, judge_llm=SHARED_JUDGE)

    merged = merged_selections(shared, ProviderSelections(llm=OWN_LLM))

    assert merged == ProviderSelections(
        llm=OWN_LLM, embedding=SHARED_EMBEDDING, judge_llm=SHARED_JUDGE
    )
    assert merged_selections(shared, ProviderSelections()) == shared


def test_a_comparison_contender_prefers_the_baseline_with_the_same_configuration():
    first = make_contender("first", top_k=1, llm=SHARED_LLM)
    same_configuration = make_contender("same", top_k=3, llm=OWN_LLM)
    comparison = make_contender("comparison", top_k=3, llm=OWN_LLM)
    other_configuration = make_contender("other", top_k=5, llm=SHARED_LLM)

    assert matching_baseline_contender(comparison, [first, same_configuration]) is (
        same_configuration
    )
    assert matching_baseline_contender(other_configuration, [first, same_configuration]) is first
    assert (
        matching_baseline_contender(
            comparison.model_copy(update={"index_id": "recursive-120-20"}), [first]
        )
        is None
    )


def tool_mode_contender(context_delivery: str, *, strategy: StrategyName = "simple") -> Contender:
    return Contender(
        contender_id="tool",
        name="Tool search",
        strategy=strategy,
        index_id="default",
        parameters=StrategyParameterSet.model_validate(
            {"simple": {"context_delivery": context_delivery}}
        ),
        provider_selections=ProviderSelections(llm=SHARED_LLM),
        providers_used=[
            ProviderProvenance(
                role="llm", connection_id="usr_1", provider_type="openai", model="no-tools-chat"
            )
        ],
    )


def test_search_tool_mode_needs_a_model_that_can_call_tools(monkeypatch):
    monkeypatch.setattr(contenders_module, "tool_calling_support", lambda *_: False)

    with pytest.raises(ContenderCannotCallToolsError) as refusal:
        ensure_tool_calling([tool_mode_contender("search_tool")])

    assert str(refusal.value).startswith(
        "Tool search answers through tools, but no-tools-chat cannot call tools. "
        "Pick another language model for it, or inject the passages."
    )
    ensure_tool_calling([tool_mode_contender("inject")])


def test_an_agentic_contender_needs_a_model_that_can_call_tools(monkeypatch):
    monkeypatch.setattr(contenders_module, "tool_calling_support", lambda *_: False)

    with pytest.raises(ContenderCannotCallToolsError) as refusal:
        ensure_tool_calling([tool_mode_contender("inject", strategy="agentic")])

    assert str(refusal.value).endswith("cannot call tools. Pick another language model for it.")


def test_an_unknown_tool_calling_support_is_allowed(monkeypatch):
    monkeypatch.setattr(contenders_module, "tool_calling_support", lambda *_: None)

    ensure_tool_calling([tool_mode_contender("search_tool")])


def test_the_baseline_match_prefers_the_contender_with_the_same_approach():
    direct = make_contender("direct", top_k=3, llm=SHARED_LLM).model_copy(
        update={"answer_approach": DIRECT_APPROACH}
    )
    quote_first = direct.model_copy(
        update={
            "contender_id": "quote",
            "answer_approach": BUILT_IN_APPROACHES_BY_ID["quote_first"].as_approach(),
        }
    )
    saved_before_approaches = direct.model_copy(
        update={"contender_id": "old", "answer_approach": None}
    )

    assert matching_baseline_contender(quote_first, [direct, quote_first]) is quote_first
    assert matching_baseline_contender(saved_before_approaches, [quote_first, direct]) is direct

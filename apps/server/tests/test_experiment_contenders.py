from rag_sdk.strategies.schemas import StrategyParameterSet
from rag_server.application.jobs.contenders import matching_baseline_contender, merged_selections
from rag_server.application.jobs.schemas import Contender
from rag_server.application.providers.role_schemas import ProviderSelection, ProviderSelections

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

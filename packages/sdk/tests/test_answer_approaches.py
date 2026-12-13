import pytest

from ragson_sdk.answering.approaches import BUILT_IN_APPROACHES, BUILT_IN_APPROACHES_BY_ID
from ragson_sdk.answering.contract import ANSWER_CONTRACT
from ragson_sdk.answering.generators.single_prompt import SinglePromptAnswerGenerator
from ragson_sdk.answering.prompts import (
    AnswerInstructionPrompt,
    AnswerPrompt,
    AnswerPromptRequest,
    CiteFirstAnswerPrompt,
    SearchToolAnswerPrompt,
    SearchToolPromptRequest,
)
from ragson_sdk.core.prompt_versions import recording_prompt_versions
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.strategies.answering_step import answer_with
from ragson_sdk.strategies.rag_strategies.agentic_prompts import (
    AgentNavigationPrompt,
    AgentNavigationWithoutGraphPrompt,
    ForcedAnswerPrompt,
    ForcedAnswerRequest,
    NavigationRequest,
)
from ragson_sdk.strategies.run import StrategyRun
from ragson_sdk.strategies.schemas import RAGQuery
from ragson_sdk.testing.language_models import FakeLanguageModel
from ragson_sdk.tracing.noop import NoopTracingRuntime

DIRECT_ANSWER_VERSION = "b0f24fc1554b"
ANSWER_REQUEST = AnswerPromptRequest(question="q", passages=())
NAVIGATION_REQUEST = NavigationRequest(question="q", max_tool_turns=3)
VERSIONS_BEFORE_APPROACHES: list[tuple[type[AnswerInstructionPrompt], FrozenModel, str]] = [
    (AnswerPrompt, ANSWER_REQUEST, DIRECT_ANSWER_VERSION),
    (CiteFirstAnswerPrompt, ANSWER_REQUEST, "a4ae47940cd4"),
    (AgentNavigationPrompt, NAVIGATION_REQUEST, "47e1d436535d"),
    (AgentNavigationWithoutGraphPrompt, NAVIGATION_REQUEST, "52c984ec3f86"),
    (ForcedAnswerPrompt, ForcedAnswerRequest(question="q", messages=()), "d0d00cd76301"),
    (
        SearchToolAnswerPrompt,
        SearchToolPromptRequest(question="q", max_searches=3),
        "f2c1643f9043",
    ),
]


@pytest.mark.parametrize(("prompt_class", "request_model", "version"), VERSIONS_BEFORE_APPROACHES)
def test_the_direct_approach_keeps_every_answer_prompt_as_it_was(
    prompt_class: type[AnswerInstructionPrompt], request_model: FrozenModel, version: str
):
    assert prompt_class().version(request_model) == version


def test_three_built_in_approaches_and_direct_adds_nothing():
    assert [approach.name for approach in BUILT_IN_APPROACHES] == [
        "Direct",
        "Quote first",
        "Reason first",
    ]
    assert BUILT_IN_APPROACHES_BY_ID["direct"].text == ""


def test_an_approach_sits_between_the_role_and_the_rules():
    quote_first = BUILT_IN_APPROACHES_BY_ID["quote_first"].text

    instruction = AnswerPrompt(approach_text=quote_first).instruction(ANSWER_REQUEST)

    assert instruction.startswith(f"{AnswerPrompt.role_line}\n{quote_first}\n")
    assert instruction.endswith(ANSWER_CONTRACT)


async def test_a_quote_first_answer_reports_a_new_prompt_version():
    generator = SinglePromptAnswerGenerator(
        language_model=FakeLanguageModel(),
        approach_text=BUILT_IN_APPROACHES_BY_ID["quote_first"].text,
    )
    query = RAGQuery(query="q", strategy="simple", knowledge_base_ids=("docs",))

    with recording_prompt_versions() as recorder:
        await answer_with(generator, query, (), StrategyRun(tracing=NoopTracingRuntime()))

    assert recorder.versions()["answer.generate"] != DIRECT_ANSWER_VERSION

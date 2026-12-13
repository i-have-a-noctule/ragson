from ragson_sdk.answering.contract import REFUSAL_SENTENCE
from ragson_sdk.answering.factory import build_answer_generator
from ragson_sdk.answering.schemas import AnswerGeneratorName, AnswerRequest
from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.prompts.schemas import PromptName
from ragson_sdk.testing.language_models import ScriptedLanguageModel

PASSAGE = RetrievedChunk(
    chunk_id="chunk-1",
    knowledge_base_id="docs",
    concept_path="policies/vacation.md",
    ordinal=0,
    text="Five unused days carry over.",
    content_hash="hash-1",
    score=0.9,
)
REQUEST = AnswerRequest(question="How many days carry over?", chunks=(PASSAGE,))


async def test_cite_first_lists_its_passages_and_returns_only_the_answer():
    language_model = ScriptedLanguageModel(
        ["Passages used: 1\nFive days carry over [policies/vacation.md]."]
    )
    generator = build_answer_generator(
        AnswerGeneratorName.CITE_FIRST, language_model=language_model
    )

    answer = await generator.generate(REQUEST)

    assert answer.text == "Five days carry over [policies/vacation.md]."
    [request] = language_model.requests
    assert request.prompt_name == PromptName.ANSWER_CITE_FIRST
    assert "Passages used:" in request.messages[0].content


async def test_cite_first_keeps_an_answer_that_names_no_passages():
    language_model = ScriptedLanguageModel(["Five days carry over."])
    generator = build_answer_generator(
        AnswerGeneratorName.CITE_FIRST, language_model=language_model
    )

    assert (await generator.generate(REQUEST)).text == "Five days carry over."


async def test_single_prompt_returns_the_model_text_as_it_is():
    language_model = ScriptedLanguageModel(["Passages used: 1\nFive days."])
    generator = build_answer_generator(
        AnswerGeneratorName.SINGLE_PROMPT, language_model=language_model
    )

    assert (await generator.generate(REQUEST)).text == "Passages used: 1\nFive days."
    assert language_model.requests[0].prompt_name == PromptName.ANSWER_GENERATE


async def test_cite_first_stores_the_refusal_when_nothing_follows_the_cited_passages():
    language_model = ScriptedLanguageModel(["Passages used: none"])
    generator = build_answer_generator(
        AnswerGeneratorName.CITE_FIRST, language_model=language_model
    )

    assert (await generator.generate(REQUEST)).text == REFUSAL_SENTENCE

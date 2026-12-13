from typing import ClassVar, override

from ragson_sdk.answering.contract import REFUSAL_SENTENCE
from ragson_sdk.answering.generators.single_prompt import SinglePromptAnswerGenerator
from ragson_sdk.answering.prompts import CITED_PASSAGES_PREFIX, AnswerPrompt, CiteFirstAnswerPrompt
from ragson_sdk.answering.schemas import AnswerGeneratorName


def _without_cited_passages_line(completion_text: str) -> str:
    first_line, _, rest = completion_text.strip().partition("\n")
    names_cited_passages = first_line.strip().lower().startswith(CITED_PASSAGES_PREFIX.lower())
    answer_after_the_cited_passages = rest.strip()
    if not names_cited_passages:
        return completion_text
    return answer_after_the_cited_passages or REFUSAL_SENTENCE


class CiteFirstAnswerGenerator(SinglePromptAnswerGenerator):
    name: ClassVar[AnswerGeneratorName] = AnswerGeneratorName.CITE_FIRST
    prompt_class: ClassVar[type[AnswerPrompt]] = CiteFirstAnswerPrompt

    @override
    def _answer_text(self, completion_text: str) -> str:
        return _without_cited_passages_line(completion_text)

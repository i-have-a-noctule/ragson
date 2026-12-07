from typing import ClassVar, override

from rag_sdk.answering.generators.single_prompt import SinglePromptAnswerGenerator
from rag_sdk.answering.prompts import CITED_PASSAGES_PREFIX, CiteFirstAnswerPrompt
from rag_sdk.answering.schemas import AnswerGeneratorName
from rag_sdk.prompts.base import Prompt


def _without_cited_passages_line(completion_text: str) -> str:
    first_line, _, rest = completion_text.strip().partition("\n")
    names_cited_passages = first_line.strip().lower().startswith(CITED_PASSAGES_PREFIX.lower())
    return rest.strip() if names_cited_passages else completion_text


class CiteFirstAnswerGenerator(SinglePromptAnswerGenerator):
    name: ClassVar[AnswerGeneratorName] = AnswerGeneratorName.CITE_FIRST
    prompt: ClassVar[Prompt] = CiteFirstAnswerPrompt()

    @override
    def _answer_text(self, completion_text: str) -> str:
        return _without_cited_passages_line(completion_text)

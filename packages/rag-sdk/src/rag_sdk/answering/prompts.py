from collections.abc import Sequence
from typing import ClassVar, override

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.core.schemas import FrozenModel
from rag_sdk.prompts.base import Prompt
from rag_sdk.prompts.schemas import PromptName

MAX_ANSWER_PASSAGE_CHARACTERS = 1500
PASSAGE_SEPARATOR = "\n\n"

ANSWER_INSTRUCTION = """You answer questions using ONLY the numbered passages provided.
Rules:
- Cite the passage's concept path in brackets, like [concepts/hybrid.md], for every claim you use.
- Reply in the same language as the question.
- If the passages are insufficient to answer, say so explicitly."""

CITED_PASSAGES_PREFIX = "Passages used:"

CITE_FIRST_INSTRUCTION = f"""You answer questions using ONLY the numbered passages provided.
First write one line that starts with "{CITED_PASSAGES_PREFIX}" and lists the numbers of the \
passages that support the answer, for example "{CITED_PASSAGES_PREFIX} 1, 3". Keep that prefix \
in English, whatever the language of the question. Write \
"{CITED_PASSAGES_PREFIX} none" when no passage helps. Then write the answer from those \
passages only.
Rules:
- Cite the passage's concept path in brackets, like [concepts/hybrid.md], for every claim you use.
- Reply in the same language as the question.
- If the passages are insufficient to answer, say so explicitly."""


class AnswerPassage(FrozenModel):
    passage_number: int
    concept_path: str
    trust_tier: str
    status: str
    text: str


class AnswerPromptRequest(FrozenModel):
    question: str
    passages: tuple[AnswerPassage, ...]


def answer_prompt_request(question: str, chunks: Sequence[RetrievedChunk]) -> AnswerPromptRequest:
    return AnswerPromptRequest(
        question=question,
        passages=tuple(
            AnswerPassage(
                passage_number=passage_number,
                concept_path=chunk.concept_path,
                trust_tier=chunk.concept.trust_tier,
                status=chunk.concept.status,
                text=chunk.text,
            )
            for passage_number, chunk in enumerate(chunks, start=1)
        ),
    )


class AnswerPrompt(Prompt):
    name = PromptName.ANSWER_GENERATE
    instruction: ClassVar[str] = ANSWER_INSTRUCTION

    @override
    def _render(self, request: FrozenModel) -> str:
        prompt_request = AnswerPromptRequest.model_validate(request)
        passages_block = PASSAGE_SEPARATOR.join(
            f"{passage.passage_number}. ({passage.concept_path}) "
            f"trust={passage.trust_tier} status={passage.status}\n"
            f"{passage.text[:MAX_ANSWER_PASSAGE_CHARACTERS]}"
            for passage in prompt_request.passages
        )
        return (
            f"{self.instruction}\n\nQuestion: {prompt_request.question}"
            f"\n\nPassages:\n{passages_block}"
        )


class CiteFirstAnswerPrompt(AnswerPrompt):
    name = PromptName.ANSWER_CITE_FIRST
    instruction: ClassVar[str] = CITE_FIRST_INSTRUCTION

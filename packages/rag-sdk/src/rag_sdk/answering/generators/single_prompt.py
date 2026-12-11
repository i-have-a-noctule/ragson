from typing import ClassVar, override

from rag_sdk.answering.base import AnswerGenerator
from rag_sdk.answering.prompts import AnswerPrompt, answer_prompt_request
from rag_sdk.answering.schemas import (
    AnswerGeneratorName,
    AnswerRequest,
    GeneratedAnswer,
    SentPrompt,
)
from rag_sdk.prompts.base import Prompt


class SinglePromptAnswerGenerator(AnswerGenerator):
    name: ClassVar[AnswerGeneratorName] = AnswerGeneratorName.SINGLE_PROMPT
    prompt: ClassVar[Prompt] = AnswerPrompt()

    @override
    def _generate(self, request: AnswerRequest) -> GeneratedAnswer:
        prompt_request = answer_prompt_request(request.question, request.chunks)
        completion_request = self.prompt.completion_request(
            prompt_request, temperature=self._temperature
        )
        completion = self._language_model.complete(completion_request)
        return GeneratedAnswer(
            text=self._answer_text(completion.text),
            usage=completion.usage,
            sent_prompt=SentPrompt.of(completion_request),
        )

    def _answer_text(self, completion_text: str) -> str:
        return completion_text

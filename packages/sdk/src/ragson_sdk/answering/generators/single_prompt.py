from typing import ClassVar, override

from ragson_sdk.answering.base import AnswerGenerator
from ragson_sdk.answering.prompts import AnswerPrompt, answer_prompt_request
from ragson_sdk.answering.schemas import (
    AnswerGeneratorName,
    AnswerRequest,
    GeneratedAnswer,
    SentPrompt,
)


class SinglePromptAnswerGenerator(AnswerGenerator):
    name: ClassVar[AnswerGeneratorName] = AnswerGeneratorName.SINGLE_PROMPT
    prompt_class: ClassVar[type[AnswerPrompt]] = AnswerPrompt

    @override
    async def _generate(self, request: AnswerRequest) -> GeneratedAnswer:
        prompt = self.answer_prompt()
        prompt_request = answer_prompt_request(request.question, request.chunks)
        completion_request = prompt.completion_request(
            prompt_request, temperature=self._temperature
        )
        completion = await self._language_model.complete(completion_request)
        return GeneratedAnswer(
            text=self.answer_text(completion.text),
            usage=completion.usage,
            sent_prompt=SentPrompt.of(completion_request),
        )

    @override
    def answer_prompt(self) -> AnswerPrompt:
        return self.prompt_class(approach_text=self._approach_text)

    @override
    def answer_text(self, completion_text: str) -> str:
        return completion_text

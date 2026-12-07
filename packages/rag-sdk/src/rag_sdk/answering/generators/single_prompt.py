from typing import ClassVar, override

from rag_sdk.answering.base import AnswerGenerator
from rag_sdk.answering.prompts import AnswerPrompt, answer_prompt_request
from rag_sdk.answering.schemas import AnswerGeneratorName, AnswerRequest, GeneratedAnswer
from rag_sdk.language_models.schemas import ChatMessage, CompletionRequest
from rag_sdk.prompts.base import Prompt


class SinglePromptAnswerGenerator(AnswerGenerator):
    name: ClassVar[AnswerGeneratorName] = AnswerGeneratorName.SINGLE_PROMPT
    prompt: ClassVar[Prompt] = AnswerPrompt()

    @override
    def _generate(self, request: AnswerRequest) -> GeneratedAnswer:
        prompt_request = answer_prompt_request(request.question, request.chunks)
        completion = self._language_model.complete(
            CompletionRequest(
                messages=(ChatMessage.user(self.prompt.generate(prompt_request)),),
                prompt_name=self.prompt.name.value,
            )
        )
        return GeneratedAnswer(text=self._answer_text(completion.text), usage=completion.usage)

    def _answer_text(self, completion_text: str) -> str:
        return completion_text

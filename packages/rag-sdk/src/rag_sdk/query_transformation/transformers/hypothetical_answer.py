from typing import ClassVar, override

from rag_sdk.language_models.schemas import ChatMessage, CompletionRequest
from rag_sdk.prompts.base import Prompt
from rag_sdk.query_transformation.base import QueryTransformer
from rag_sdk.query_transformation.prompts import (
    HypotheticalAnswerPrompt,
    HypotheticalAnswerRequest,
)
from rag_sdk.query_transformation.schemas import (
    QueryTransformerName,
    QueryVariants,
    TransformRequest,
)


class HypotheticalAnswerTransformer(QueryTransformer):
    """HyDE: searches with a short answer the model writes, since it reads like the documents."""

    name: ClassVar[QueryTransformerName] = QueryTransformerName.HYPOTHETICAL_ANSWER
    prompt: ClassVar[Prompt] = HypotheticalAnswerPrompt()

    @override
    def _transform(self, request: TransformRequest) -> QueryVariants:
        completion = self._language_model.complete(
            CompletionRequest(
                messages=(
                    ChatMessage.user(
                        self.prompt.generate(HypotheticalAnswerRequest(query=request.query))
                    ),
                ),
                prompt_name=self.prompt.name.value,
            )
        )
        hypothetical_answer = completion.text.strip()
        queries = (hypothetical_answer,) if hypothetical_answer else ()
        return QueryVariants(queries=queries, usage=completion.usage)

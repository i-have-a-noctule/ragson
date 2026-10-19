from typing_extensions import override

from rag_sdk.core.schemas import FrozenModel
from rag_sdk.prompts.base import Prompt
from rag_sdk.prompts.schemas import PromptName

QUERY_VARIANTS_INSTRUCTION = """You expand a question into alternative search queries.
Rules:
- Keep the SAME language as the original question.
- Each variant must search for the same information from a different angle or vocabulary.
- Respond ONLY with a JSON array of strings. No prose."""


class QueryVariantsRequest(FrozenModel):
    query: str
    variant_count: int


class QueryVariantsPrompt(Prompt):
    name = PromptName.RETRIEVE_QUERY_VARIANTS

    @override
    def _render(self, request: FrozenModel) -> str:
        prompt_request = QueryVariantsRequest.model_validate(request)
        return (
            f"{QUERY_VARIANTS_INSTRUCTION}\n\nQuestion: {prompt_request.query}\n\n"
            f"Generate {prompt_request.variant_count} alternative search queries."
        )

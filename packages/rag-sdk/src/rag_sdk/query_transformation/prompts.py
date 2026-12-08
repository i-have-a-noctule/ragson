from typing import override

from rag_sdk.core.schemas import FrozenModel
from rag_sdk.prompts.base import Prompt
from rag_sdk.prompts.schemas import PromptName

QUERY_VARIANTS_INSTRUCTION = """You expand a question into alternative search queries.
Rules:
- Keep the SAME language as the original question.
- Keep codes, IDs, names and numbers exactly as written in every variant.
- If the question asks about two things, give at least one variant for each part.
- Mix the variants: one short keyword query, one full question with synonyms. No variant repeats \
the original question.
- Write exactly the number of variants that the user message asks for.
- Respond ONLY with a JSON array of strings. No prose.
Example output for 3 variants about the setup of the VPN-200 client:
["VPN-200 client setup steps", "How do I install and configure the VPN-200 remote access \
client?", "VPN-200 connection settings"]"""


class QueryVariantsRequest(FrozenModel):
    query: str
    variant_count: int


class QueryVariantsPrompt(Prompt):
    name = PromptName.RETRIEVE_QUERY_VARIANTS

    @override
    def _instruction(self, request: FrozenModel) -> str:
        return QUERY_VARIANTS_INSTRUCTION

    @override
    def _data(self, request: FrozenModel) -> str:
        prompt_request = QueryVariantsRequest.model_validate(request)
        return (
            f"Question: {prompt_request.query}\n\n"
            f"Write exactly {prompt_request.variant_count} strings."
        )


HYPOTHETICAL_ANSWER_INSTRUCTION = """You write the passage a document would hold to answer \
the question.
Rules:
- Keep the SAME language as the question.
- Write 2 to 4 sentences of plain prose, as the document itself would say it.
- Do not invent numbers, dates or names that are not in the question; use general words.
- Do not say that you are guessing, and do not add a title or a list."""


class HypotheticalAnswerRequest(FrozenModel):
    query: str


class HypotheticalAnswerPrompt(Prompt):
    name = PromptName.QUERY_HYPOTHETICAL_ANSWER

    @override
    def _instruction(self, request: FrozenModel) -> str:
        return HYPOTHETICAL_ANSWER_INSTRUCTION

    @override
    def _data(self, request: FrozenModel) -> str:
        prompt_request = HypotheticalAnswerRequest.model_validate(request)
        return f"Question: {prompt_request.query}"

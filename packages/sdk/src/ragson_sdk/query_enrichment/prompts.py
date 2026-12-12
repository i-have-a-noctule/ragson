from collections.abc import Sequence
from typing import override

from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.prompts.base import Prompt
from ragson_sdk.prompts.schemas import PromptName

SHARED_RULES = """- Keep the SAME language as the question.
- Keep codes, IDs, names and numbers exactly as written.
- Respond ONLY with JSON. No prose and no code fence."""

REWRITE_INSTRUCTION = f"""You rewrite a user question into one clear search query for a \
document search.
Rules:
{SHARED_RULES}
- Name the topic with the words a document would use; drop greetings, filler and \
first-person phrasing.
- Keep every constraint of the question (who, what, when, which product).
- Write one query, not an answer.
Output: a JSON array with exactly one string.
Example: for "can I get anything back if I stop my plan early?" write
["Refund eligibility for early subscription cancellation"]"""

DECOMPOSE_INSTRUCTION = f"""You split a question into the sub-questions a document search \
must answer one by one.
Rules:
{SHARED_RULES}
- Each sub-question stands alone: repeat the subject instead of "it" or "they".
- A question that asks about one thing stays one sub-question.
- Never write more sub-questions than the user message allows.
Output: a JSON array of strings.
Example: for "Who approves travel and how fast are expenses refunded?" write
["Who approves business travel requests?", "How long does an expense refund take?"]"""

EXPAND_INSTRUCTION = f"""You add related search terms to each numbered search query: \
synonyms, the formal name of a colloquial word, and closely related concepts a document \
would use.
Rules:
{SHARED_RULES}
- Do not repeat words that are already in the query.
- Never write more terms per query than the user message allows.
Output: a JSON array with one object per query, in this shape:
[{{"query_number": 1, "terms": ["term", "term"]}}]
Example: for "1. parental leave" write
[{{"query_number": 1, "terms": ["maternity leave", "paternity leave", "family leave"]}}]"""

HYPOTHETICAL_ANSWER_INSTRUCTION = f"""You write, for each numbered search query, the passage \
a document would hold to answer it.
Rules:
{SHARED_RULES}
- Write 2 to 4 sentences of plain prose for each query, as the document itself would say it.
- Do not invent numbers, dates or names that are not in the query; use general words.
- Do not say that you are guessing, and do not add a title or a list.
Output: a JSON array of strings, one passage per query, in the order of the queries."""


class RewriteRequest(FrozenModel):
    query: str


class DecomposeRequest(FrozenModel):
    query: str
    maximum_sub_questions: int


class ExpandRequest(FrozenModel):
    queries: tuple[str, ...]
    maximum_terms: int


class HypotheticalAnswersRequest(FrozenModel):
    queries: tuple[str, ...]


def numbered_queries(queries: Sequence[str]) -> str:
    return "\n".join(f"{number}. {query}" for number, query in enumerate(queries, start=1))


class RewritePrompt(Prompt):
    name = PromptName.ENRICH_REWRITE

    @override
    def _instruction(self, request: FrozenModel) -> str:
        return REWRITE_INSTRUCTION

    @override
    def _data(self, request: FrozenModel) -> str:
        prompt_request = RewriteRequest.model_validate(request)
        return f"Question: {prompt_request.query}"


class DecomposePrompt(Prompt):
    name = PromptName.ENRICH_DECOMPOSE

    @override
    def _instruction(self, request: FrozenModel) -> str:
        return DECOMPOSE_INSTRUCTION

    @override
    def _data(self, request: FrozenModel) -> str:
        prompt_request = DecomposeRequest.model_validate(request)
        return (
            f"Question: {prompt_request.query}\n\n"
            f"Write at most {prompt_request.maximum_sub_questions} sub-questions."
        )


class ExpandPrompt(Prompt):
    name = PromptName.ENRICH_EXPAND

    @override
    def _instruction(self, request: FrozenModel) -> str:
        return EXPAND_INSTRUCTION

    @override
    def _data(self, request: FrozenModel) -> str:
        prompt_request = ExpandRequest.model_validate(request)
        return (
            f"Search queries:\n{numbered_queries(prompt_request.queries)}\n\n"
            f"Write at most {prompt_request.maximum_terms} terms per query."
        )


class HypotheticalAnswersPrompt(Prompt):
    name = PromptName.ENRICH_HYPOTHETICAL_ANSWER

    @override
    def _instruction(self, request: FrozenModel) -> str:
        return HYPOTHETICAL_ANSWER_INSTRUCTION

    @override
    def _data(self, request: FrozenModel) -> str:
        prompt_request = HypotheticalAnswersRequest.model_validate(request)
        return (
            f"Search queries:\n{numbered_queries(prompt_request.queries)}\n\n"
            f"Write exactly {len(prompt_request.queries)} passages."
        )

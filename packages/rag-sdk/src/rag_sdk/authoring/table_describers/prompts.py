from typing_extensions import override

from rag_sdk.core.schemas import FrozenModel
from rag_sdk.prompts.base import Prompt
from rag_sdk.prompts.schemas import PromptName

TABLE_SUBJECT_INSTRUCTION = """You describe a data table for a search index.
Write one paragraph of two to four sentences about the subject of the table:
what one row records, and which questions the table can answer.
Use only the facts in the profile. Do not invent numbers, names or dates.
Reply with the paragraph only, as plain text."""


class TableSubjectPromptRequest(FrozenModel):
    profile_text: str


class TableSubjectPrompt(Prompt):
    name = PromptName.AUTHORING_TABLE_SUBJECT

    @override
    def _render(self, request: FrozenModel) -> str:
        prompt_request = TableSubjectPromptRequest.model_validate(request)
        return f"{TABLE_SUBJECT_INSTRUCTION}\n\nProfile:\n{prompt_request.profile_text}"

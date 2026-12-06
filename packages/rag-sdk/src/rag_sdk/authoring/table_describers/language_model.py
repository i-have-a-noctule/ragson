from typing_extensions import override

from rag_sdk.authoring.schemas import TableDescriberName, TableDescription, TableDescriptionRequest
from rag_sdk.authoring.table_describers.base import TableDescriber
from rag_sdk.authoring.table_describers.prompts import (
    TableSubjectPrompt,
    TableSubjectPromptRequest,
)
from rag_sdk.authoring.table_describers.template import table_profile_text
from rag_sdk.core.logging import get_logger
from rag_sdk.language_models.base import LanguageModel
from rag_sdk.language_models.errors import LanguageModelRequestError
from rag_sdk.language_models.schemas import ChatMessage, CompletionRequest
from rag_sdk.tracing.base import TracingRuntime

logger = get_logger(__name__)


class LanguageModelTableDescriber(TableDescriber):
    name = TableDescriberName.LANGUAGE_MODEL

    def __init__(
        self, *, language_model: LanguageModel, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        self._language_model = language_model
        self._prompt = TableSubjectPrompt()

    @override
    def _describe(self, request: TableDescriptionRequest) -> TableDescription:
        profile = request.profile
        template_text = table_profile_text(profile)
        prompt_request = TableSubjectPromptRequest(profile_text=template_text)
        try:
            completion = self._language_model.complete(
                CompletionRequest(
                    messages=(ChatMessage.user(self._prompt.generate(prompt_request)),),
                    prompt_name=self._prompt.name.value,
                )
            )
        except LanguageModelRequestError as error:
            logger.warning(
                "table_description_fallback", table_id=profile.table_id, error=str(error)
            )
            return TableDescription(text=template_text)
        subject_paragraph = completion.text.strip()
        return TableDescription(
            text=table_profile_text(profile, subject_paragraph=subject_paragraph or None),
            usage=completion.usage,
        )

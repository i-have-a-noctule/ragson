import json
import re
from collections.abc import Sequence
from typing import ClassVar

from typing_extensions import override

from rag_sdk.core.schemas import ModelUsage
from rag_sdk.language_models.base import LanguageModel
from rag_sdk.language_models.schemas import (
    ChatMessage,
    CompletionRequest,
    CompletionResult,
    LanguageModelName,
)
from rag_sdk.tracing.base import TracingRuntime

FAKE_ANSWER = "Respuesta sintética de prueba."
PASSAGE_ID_PATTERN = re.compile(r"\[id: ([^\]]+)\]")
CONCEPT_PATH_PATTERN = re.compile(r"\(([^)]+\.md)\)")
RERANKER_PROMPT_MARKER = "relevance assessor"
EVIDENCE_JUDGE_PROMPT_MARKER = "evidence judge"
VARIANTS_PROMPT_MARKER = "expand a question"
ANSWER_PROMPT_MARKER = "ONLY the numbered passages"
FAKE_SCORE_BASE = 10
RELEVANT_VERDICT_COUNT = 3
FAKE_VARIANT_TEXTS = ["variante uno", "variante dos", "variante tres"]
FAKE_VARIANT_COUNT = len(FAKE_VARIANT_TEXTS)
FAKE_USAGE = ModelUsage(prompt_tokens=10, completion_tokens=5)


def _last_user_content(messages: Sequence[ChatMessage]) -> str:
    return next(
        (message.content or "" for message in reversed(messages) if message.role == "user"), ""
    )


class FakeLanguageModel(LanguageModel):
    name: ClassVar[LanguageModelName] = LanguageModelName.LITELLM

    def __init__(
        self, model_name: str = "fake-chat", *, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        self._model_name = model_name
        self.tool_script: list[CompletionResult] = []
        self.calls: list[tuple[ChatMessage, ...]] = []

    @property
    @override
    def model_name(self) -> str:
        return self._model_name

    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        self.calls.append(request.messages)
        if request.tools:
            if self.tool_script:
                return self.tool_script.pop(0)
            return CompletionResult(content=FAKE_ANSWER, usage=FAKE_USAGE)
        prompt_content = _last_user_content(request.messages)
        return CompletionResult(content=self._scripted_content(prompt_content), usage=FAKE_USAGE)

    def _scripted_content(self, prompt_content: str) -> str:
        passage_ids = PASSAGE_ID_PATTERN.findall(prompt_content)
        if RERANKER_PROMPT_MARKER in prompt_content:
            return json.dumps(
                [
                    {"id": passage_id, "score": FAKE_SCORE_BASE - position}
                    for position, passage_id in enumerate(passage_ids)
                ]
            )
        if EVIDENCE_JUDGE_PROMPT_MARKER in prompt_content:
            return json.dumps(
                [
                    {
                        "id": passage_id,
                        "score": FAKE_SCORE_BASE - position,
                        "verdict": (
                            "relevant" if position < RELEVANT_VERDICT_COUNT else "irrelevant"
                        ),
                        "reason": f"reason {position}",
                    }
                    for position, passage_id in enumerate(passage_ids)
                ]
            )
        if VARIANTS_PROMPT_MARKER in prompt_content:
            return json.dumps(FAKE_VARIANT_TEXTS)
        if ANSWER_PROMPT_MARKER in prompt_content:
            cited_paths = CONCEPT_PATH_PATTERN.findall(prompt_content)
            return f"Respuesta basada en {cited_paths[0] if cited_paths else 'los pasajes'}."
        return FAKE_ANSWER

import json
import re
from collections.abc import Sequence
from typing import ClassVar, override

from pydantic import JsonValue

from ragson_sdk.core.schemas import JsonObject, ModelUsage
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.language_models.errors import LanguageModelError
from ragson_sdk.language_models.schemas import (
    ChatMessage,
    CompletionRequest,
    CompletionResult,
    LanguageModelName,
    ToolCall,
)
from ragson_sdk.reranking.prompts import MINIMUM_RELEVANT_SCORE
from ragson_sdk.tracing.base import TracingRuntime

FAKE_ANSWER = "Respuesta sintética de prueba."
PASSAGE_ID_PATTERN = re.compile(r"\[id: ([^\]]+)\]")
CONCEPT_PATH_PATTERN = re.compile(r"\(([^)]+\.md)\)")
EVIDENCE_JUDGE_PROMPT_MARKER = "evidence judge"
REWRITE_PROMPT_MARKER = "You rewrite a user question"
DECOMPOSE_PROMPT_MARKER = "You split a question"
EXPAND_PROMPT_MARKER = "You add related search terms"
HYPOTHETICAL_ANSWER_PROMPT_MARKER = "You write, for each numbered search query"
ENTITIES_PROMPT_MARKER = "You list the named entities of one passage"
FACTS_PROMPT_MARKER = "You write the facts of one passage"
FACT_FILTER_PROMPT_MARKER = "You choose the facts that help"
PASSAGE_TITLE_PATTERN = re.compile(r"^<passage>\nTitle: (.+)$", re.MULTILINE)
FAKE_FACT_OBJECT = "the knowledge base"
NUMBERED_QUERY_PATTERN = re.compile(r"^\d+\. ", re.MULTILINE)
FAKE_REWRITTEN_QUERY = "consulta reescrita"
FAKE_SUB_QUESTIONS = ["subpregunta uno", "subpregunta dos"]
FAKE_EXPANSION_TERM = "término relacionado"
FAKE_HYPOTHETICAL_ANSWER = "Respuesta hipotética de un documento."
ANSWER_PROMPT_MARKER = "from the numbered passages"
FOLDER_PLAN_PROMPT_MARKER = "topic folders a reader would browse"
FILE_CATALOGUE_PROMPT_MARKER = "writing the catalogue"
BATCH_FILE_PATTERN = re.compile(r"^\[file (d\d+)\] (.+?) \(file name: ", re.MULTILINE)
BATCH_HEADER = "Batch:"
FAKE_FOLDER_ID = "f1"
FAKE_OUTPUT_CALL_ID = "fake-output"
FAKE_SCORE_BASE = 10
RELEVANT_VERDICT_COUNT = 3
FAKE_USAGE = ModelUsage(prompt_tokens=10, completion_tokens=5, calls=1)


def _fake_judge_score(position: int) -> float:
    """The first passages score as relevant and the rest below the threshold, all descending."""
    if position < RELEVANT_VERDICT_COUNT:
        return FAKE_SCORE_BASE - position
    return (MINIMUM_RELEVANT_SCORE - 1) / (1 + position - RELEVANT_VERDICT_COUNT)


def _prompt_text(messages: Sequence[ChatMessage]) -> str:
    instructions = [message.content or "" for message in messages if message.role == "system"]
    last_user_content = next(
        (message.content or "" for message in reversed(messages) if message.role == "user"), ""
    )
    return "\n\n".join([*instructions, last_user_content])


def _enrichment_output(prompt_content: str) -> str | None:
    numbered_query_count = len(NUMBERED_QUERY_PATTERN.findall(prompt_content))
    if REWRITE_PROMPT_MARKER in prompt_content:
        return json.dumps([FAKE_REWRITTEN_QUERY])
    if DECOMPOSE_PROMPT_MARKER in prompt_content:
        return json.dumps(FAKE_SUB_QUESTIONS)
    if EXPAND_PROMPT_MARKER in prompt_content:
        return json.dumps(
            [
                {"query_number": query_number, "terms": [FAKE_EXPANSION_TERM]}
                for query_number in range(1, numbered_query_count + 1)
            ]
        )
    if HYPOTHETICAL_ANSWER_PROMPT_MARKER in prompt_content:
        return json.dumps([FAKE_HYPOTHETICAL_ANSWER] * numbered_query_count)
    return None


def _extraction_output(prompt_content: str) -> str | None:
    """Every passage names its document, so the chunks of one document share an entity."""
    titles = PASSAGE_TITLE_PATTERN.findall(prompt_content)
    if ENTITIES_PROMPT_MARKER in prompt_content:
        return json.dumps(titles)
    if FACTS_PROMPT_MARKER in prompt_content:
        return json.dumps([[title, "belongs to", FAKE_FACT_OBJECT] for title in titles])
    if FACT_FILTER_PROMPT_MARKER in prompt_content:
        return json.dumps([1])
    return None


def _authoring_output(prompt_content: str) -> JsonObject | None:
    if FOLDER_PLAN_PROMPT_MARKER in prompt_content:
        folder: JsonObject = {
            "id": FAKE_FOLDER_ID,
            "title": "Topics",
            "description": "Every topic.",
            "intro": "Every file of the knowledge base.",
        }
        return {"folders": [folder]}
    if FILE_CATALOGUE_PROMPT_MARKER not in prompt_content:
        return None
    batch = prompt_content.split(BATCH_HEADER, 1)[-1]
    files: list[JsonValue] = [
        {
            "id": file_id,
            "folder": FAKE_FOLDER_ID,
            "title": title,
            "description": f"{title}, as the agent describes it.",
            "tags": ["agent"],
            "summary": f"A summary of {title}.",
        }
        for file_id, title in BATCH_FILE_PATTERN.findall(batch)
    ]
    return {"files": files}


class FakeLanguageModel(LanguageModel):
    name: ClassVar[LanguageModelName] = LanguageModelName.LITELLM

    def __init__(
        self, model_name: str = "fake-chat", *, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        self._model_name = model_name
        # A scripted error is raised by its call, as a provider would.
        self.tool_script: list[CompletionResult | LanguageModelError] = []
        self.calls: list[tuple[ChatMessage, ...]] = []
        self.requests: list[CompletionRequest] = []

    @property
    @override
    def model_name(self) -> str:
        return self._model_name

    @override
    async def _complete(self, request: CompletionRequest) -> CompletionResult:
        self.calls.append(request.messages)
        self.requests.append(request)
        prompt_content = _prompt_text(request.messages)
        if request.tools:
            return self._tool_completion(request, prompt_content)
        return CompletionResult(content=self._scripted_content(prompt_content), usage=FAKE_USAGE)

    # Agents list their output tool after their function tools, so the last tool is the answer.
    def _tool_completion(self, request: CompletionRequest, prompt_content: str) -> CompletionResult:
        if self.tool_script:
            scripted = self.tool_script.pop(0)
            if isinstance(scripted, LanguageModelError):
                raise scripted
            return scripted
        authoring_output = _authoring_output(prompt_content)
        if authoring_output is None:
            return CompletionResult(content=FAKE_ANSWER, usage=FAKE_USAGE)
        output_call = ToolCall(
            call_id=FAKE_OUTPUT_CALL_ID, name=request.tools[-1].name, arguments=authoring_output
        )
        return CompletionResult(content=None, tool_calls=(output_call,), usage=FAKE_USAGE)

    def _scripted_content(self, prompt_content: str) -> str:
        passage_ids = PASSAGE_ID_PATTERN.findall(prompt_content)
        if EVIDENCE_JUDGE_PROMPT_MARKER in prompt_content:
            return json.dumps(
                [
                    {
                        "id": passage_id,
                        "reason": f"reason {position}",
                        "score": _fake_judge_score(position),
                    }
                    for position, passage_id in enumerate(passage_ids)
                ]
            )
        json_output = _enrichment_output(prompt_content) or _extraction_output(prompt_content)
        if json_output is not None:
            return json_output
        if ANSWER_PROMPT_MARKER in prompt_content:
            cited_paths = CONCEPT_PATH_PATTERN.findall(prompt_content)
            return f"Respuesta basada en {cited_paths[0] if cited_paths else 'los pasajes'}."
        return FAKE_ANSWER


class ScriptedLanguageModel(LanguageModel):
    name: ClassVar[LanguageModelName] = LanguageModelName.LITELLM

    def __init__(
        self,
        contents: Sequence[str],
        model_name: str = "scripted-chat",
        *,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._model_name = model_name
        self._contents = list(contents)
        self.requests: list[CompletionRequest] = []

    @property
    @override
    def model_name(self) -> str:
        return self._model_name

    @override
    async def _complete(self, request: CompletionRequest) -> CompletionResult:
        self.requests.append(request)
        return CompletionResult(content=self._contents.pop(0), usage=FAKE_USAGE)

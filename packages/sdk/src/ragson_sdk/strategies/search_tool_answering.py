from collections.abc import Sequence
from dataclasses import dataclass
from time import perf_counter
from typing import Protocol

from pydantic import Field, ValidationError

from ragson_sdk.answering.prompts import (
    SearchToolAnswerPrompt,
    SearchToolPromptRequest,
    prompt_text,
)
from ragson_sdk.answering.schemas import SentPrompt
from ragson_sdk.chunks.schemas import ConceptFilter, KnowledgeBaseVocabulary, RetrievedChunk
from ragson_sdk.core.latency import elapsed_milliseconds_since, measure_latency, record_latency
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.language_models.schemas import ChatMessage, CompletionRequest, ToolCall, ToolSpec
from ragson_sdk.selection.parent_expansion import holds_whole_text
from ragson_sdk.strategies.agent_tools.search_filters import (
    SearchFilterArguments,
    search_filters_schema,
)
from ragson_sdk.strategies.answering_step import ANSWER_STEP_NAME
from ragson_sdk.strategies.audit import answer_stage, prompt_stage
from ragson_sdk.strategies.rag_strategies.agentic_prompts import (
    ForcedAnswerPrompt,
    ForcedAnswerRequest,
)
from ragson_sdk.strategies.run import StrategyRun
from ragson_sdk.strategies.schemas import RAGQuery, StrategyOutcome

SEARCH_TOOL_NAME = "search"
SEARCH_TOOL_STEP_NAME = f"answer.tool:{SEARCH_TOOL_NAME}"
PROMPT_MESSAGE_COUNT = 2
PASSAGE_SEPARATOR = "\n\n"
NO_PASSAGES_FOUND = "no passages found"
NO_SEARCH_LEFT = "No search is left. Answer with the passages you found."


class PassageSearch(Protocol):
    async def __call__(
        self, search_text: str, requested_filter: ConceptFilter | None
    ) -> tuple[RetrievedChunk, ...]: ...


@dataclass(frozen=True, slots=True)
class SearchToolAnswering:
    language_model: LanguageModel
    vocabulary: KnowledgeBaseVocabulary
    max_searches: int
    temperature: float | None
    approach_text: str = ""


class PipelineSearchArguments(FrozenModel):
    query: str = Field(min_length=1)
    filters: SearchFilterArguments = SearchFilterArguments()


def search_tool_spec(vocabulary: KnowledgeBaseVocabulary) -> ToolSpec:
    return ToolSpec(
        name=SEARCH_TOOL_NAME,
        description=(
            "Searches the knowledge base with the retrieval pipeline of this run and returns "
            "the best passages: path, title, trust tier, status and text."
        ),
        parameters_schema={
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "The names, codes and key words of one topic",
                },
                "filters": search_filters_schema(vocabulary),
            },
            "required": ["query"],
        },
    )


async def answer_with_search_tool(
    answering: SearchToolAnswering, query: RAGQuery, search: PassageSearch, run: StrategyRun
) -> StrategyOutcome:
    """The answer model searches with the pipeline as a tool, then answers from what it found."""
    conversation = _SearchToolConversation(answering, query, search, run)
    answer = await conversation.run_until_answered()
    run.step(
        ANSWER_STEP_NAME,
        {"passages": len(conversation.found_passages), "searches": conversation.searches_made},
    )
    run.audit_stage(answer_stage(ANSWER_STEP_NAME, answer, latency_ms=None))
    return StrategyOutcome(
        answer=answer,
        chunks=conversation.found_passages,
        refused=not conversation.found_passages,
    )


class _SearchToolConversation:
    def __init__(
        self,
        answering: SearchToolAnswering,
        query: RAGQuery,
        search: PassageSearch,
        run: StrategyRun,
    ) -> None:
        self._answering = answering
        self._question = query.query
        self._search = search
        self._run = run
        self._prompt = SearchToolAnswerPrompt(approach_text=answering.approach_text)
        prompt_request = SearchToolPromptRequest(
            question=query.query, max_searches=answering.max_searches
        )
        self._prompt_version = self._prompt.version(prompt_request)
        self._messages = list(self._prompt.messages(prompt_request))
        self._tool_spec = search_tool_spec(answering.vocabulary)
        self._found: dict[str, RetrievedChunk] = {}
        self.searches_made = 0

    @property
    def found_passages(self) -> tuple[RetrievedChunk, ...]:
        return tuple(self._found.values())

    @property
    def _has_searches_left(self) -> bool:
        return self.searches_made < self._answering.max_searches

    async def run_until_answered(self) -> str:
        self._run.audit_stage(
            prompt_stage(
                SentPrompt(
                    prompt_name=self._prompt.name.value,
                    prompt_version=self._prompt_version,
                    data=self._messages[-1].content or "",
                )
            )
        )
        for _turn in range(self._answering.max_searches):
            if not self._has_searches_left:
                break
            turn_started = perf_counter()
            completion = await self._answering.language_model.complete(
                CompletionRequest(
                    messages=tuple(self._messages),
                    tools=(self._tool_spec,),
                    prompt_name=self._prompt.name.value,
                    prompt_version=self._prompt_version,
                    temperature=self._answering.temperature,
                )
            )
            self._run.add_usage(completion.usage)
            if not completion.tool_calls:
                record_latency("answer_generation", elapsed_milliseconds_since(turn_started))
                return completion.text
            record_latency("agent_reasoning", elapsed_milliseconds_since(turn_started))
            self._messages.append(
                ChatMessage(
                    role="assistant", content=completion.content, tool_calls=completion.tool_calls
                )
            )
            await self._answer_tool_calls(completion.tool_calls)
        return await self._forced_answer()

    async def _answer_tool_calls(self, tool_calls: Sequence[ToolCall]) -> None:
        for call in tool_calls:
            self._messages.append(
                ChatMessage(
                    role="tool", tool_call_id=call.call_id, content=await self._reply_to(call)
                )
            )

    async def _reply_to(self, call: ToolCall) -> str:
        """Only a search counts against the cap; a call to another tool gets an error text."""
        if call.name != SEARCH_TOOL_NAME:
            return f"unknown tool: {call.name}"
        if not self._has_searches_left:
            return NO_SEARCH_LEFT
        return await self._search_reply(call)

    async def _search_reply(self, call: ToolCall) -> str:
        self.searches_made += 1
        tool_call_position = self._run.audit_position
        with self._run.stage(SEARCH_TOOL_STEP_NAME, input=call.arguments) as stage:
            passages, reply = await self._searched(call)
            stage.detail({"arguments": call.arguments, "passages": len(passages)})
        self._run.audit_tool_call(call.arguments, passages, position=tool_call_position)
        for passage in passages:
            if not holds_whole_text(self._found.values(), passage):
                self._found.setdefault(passage.chunk_id, passage)
        return reply

    async def _searched(self, call: ToolCall) -> tuple[tuple[RetrievedChunk, ...], str]:
        try:
            arguments = PipelineSearchArguments.model_validate(
                call.arguments, context=self._answering.vocabulary
            )
        except ValidationError as error:
            return (), f"invalid arguments for {SEARCH_TOOL_NAME}: {error}"
        passages = await self._search(arguments.query, arguments.filters.concept_filter())
        if not passages:
            return (), NO_PASSAGES_FOUND
        return passages, PASSAGE_SEPARATOR.join(_passage_text(passage) for passage in passages)

    async def _forced_answer(self) -> str:
        forced_prompt = ForcedAnswerPrompt(approach_text=self._answering.approach_text)
        completion_request = forced_prompt.completion_request(
            ForcedAnswerRequest(
                question=self._question,
                messages=tuple(self._messages[PROMPT_MESSAGE_COUNT:]),
            ),
            temperature=self._answering.temperature,
        )
        self._run.audit_stage(prompt_stage(SentPrompt.of(completion_request)))
        with measure_latency("answer_generation"):
            completion = await self._answering.language_model.complete(completion_request)
        self._run.add_usage(completion.usage)
        return completion.text


def _passage_text(passage: RetrievedChunk) -> str:
    concept = passage.concept
    return (
        f"({passage.concept_path}) {concept.title or ''} "
        f"trust={concept.trust_tier} status={concept.status}\n"
        f"{prompt_text(passage)}"
    )

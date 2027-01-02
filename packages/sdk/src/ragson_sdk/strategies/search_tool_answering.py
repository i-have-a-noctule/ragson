from collections.abc import Sequence
from dataclasses import dataclass
from typing import Protocol

from pydantic import Field, ValidationError

from ragson_sdk.answering.prompts import (
    SearchToolAnswerPrompt,
    SearchToolPromptRequest,
    prompt_text,
)
from ragson_sdk.chunks.schemas import ConceptFilter, KnowledgeBaseVocabulary, RetrievedChunk
from ragson_sdk.core.ranking import ranked_by_relevance
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.language_models.schemas import ToolCall, ToolSpec
from ragson_sdk.selection.parent_expansion import holds_whole_text
from ragson_sdk.strategies.agent_tools.base import AgentToolOutput, failed_output
from ragson_sdk.strategies.agent_tools.search_filters import (
    SearchFilterArguments,
    search_filters_schema,
)
from ragson_sdk.strategies.answering_step import ANSWER_STEP_NAME
from ragson_sdk.strategies.audit import answer_stage
from ragson_sdk.strategies.rag_strategies.just_grep_prompts import ForcedAnswerPrompt
from ragson_sdk.strategies.run import StrategyRun
from ragson_sdk.strategies.schemas import RAGQuery, StrategyOutcome
from ragson_sdk.strategies.tool_loop import ToolLoop, run_tool_loop

SEARCH_TOOL_NAME = "search"
SEARCH_TOOL_STEP_NAME = f"answer.tool:{SEARCH_TOOL_NAME}"
PASSAGE_SEPARATOR = "\n\n"
NO_NEW_PASSAGES_FOUND = "no new passages found"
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
    passage_budget: int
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
            "the best passages it has not returned yet: path, title, trust tier, status and "
            "text. All searches together return a limited number of passages."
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
    prompt = SearchToolAnswerPrompt(approach_text=answering.approach_text)
    prompt_request = SearchToolPromptRequest(
        question=query.query, max_searches=answering.max_searches
    )
    searches = _PassageSearches(answering, search, run)
    loop = ToolLoop(
        language_model=answering.language_model,
        tool_specs=(search_tool_spec(answering.vocabulary),),
        prompt_name=prompt.name.value,
        prompt_version=prompt.version(prompt_request),
        max_turns=answering.max_searches,
        turn_temperature=answering.temperature,
        answer_temperature=answering.temperature,
        forced_answer_prompt=ForcedAnswerPrompt(approach_text=answering.approach_text),
    )
    outcome = await run_tool_loop(
        loop,
        question=query.query,
        messages=list(prompt.messages(prompt_request)),
        tools=searches,
        run=run,
    )
    run.step(
        ANSWER_STEP_NAME,
        {"passages": len(searches.found_passages), "searches": searches.searches_made},
    )
    run.audit_stage(
        answer_stage(
            ANSWER_STEP_NAME, outcome.answer, latency_ms=None, evidence=searches.found_passages
        )
    )
    return StrategyOutcome(
        answer=outcome.answer,
        chunks=ranked_by_relevance(searches.found_passages),
        refused=not searches.found_passages,
    )


class _PassageSearches:
    """The search tool: the searches together return at most `passage_budget` passages."""

    def __init__(
        self, answering: SearchToolAnswering, search: PassageSearch, run: StrategyRun
    ) -> None:
        self._answering = answering
        self._search = search
        self._run = run
        self._found: dict[str, RetrievedChunk] = {}
        self.searches_made = 0

    @property
    def found_passages(self) -> tuple[RetrievedChunk, ...]:
        return tuple(self._found.values())

    @property
    def has_turns_left(self) -> bool:
        return self.searches_made < self._answering.max_searches

    @property
    def _passages_left(self) -> int:
        return self._answering.passage_budget - len(self._found)

    async def reply(self, call: ToolCall) -> AgentToolOutput:
        """Only a search counts against the cap; a call to another tool gets an error text."""
        if call.name != SEARCH_TOOL_NAME:
            return failed_output(f"unknown tool: {call.name}")
        if not self.has_turns_left or self._passages_left <= 0:
            return AgentToolOutput(text=NO_SEARCH_LEFT)
        return await self._search_reply(call)

    async def _search_reply(self, call: ToolCall) -> AgentToolOutput:
        self.searches_made += 1
        tool_call_position = self._run.audit_position
        with self._run.stage(SEARCH_TOOL_STEP_NAME, input=call.arguments) as stage:
            search_output = await self._searched(call)
            stage.detail(
                {"arguments": call.arguments, "passages": len(search_output.touched_chunks)}
            )
        self._run.audit_tool_call(
            call.arguments,
            search_output.touched_chunks,
            position=tool_call_position,
            error=search_output.error,
        )
        for passage in search_output.touched_chunks:
            self._found[passage.chunk_id] = passage
        return search_output

    async def _searched(self, call: ToolCall) -> AgentToolOutput:
        try:
            arguments = PipelineSearchArguments.model_validate(
                call.arguments, context=self._answering.vocabulary
            )
        except ValidationError as error:
            return failed_output(f"invalid arguments for {SEARCH_TOOL_NAME}: {error}")
        passages = self._new_passages(
            await self._search(arguments.query, arguments.filters.concept_filter())
        )
        if not passages:
            return AgentToolOutput(text=NO_NEW_PASSAGES_FOUND)
        return AgentToolOutput(
            text=PASSAGE_SEPARATOR.join(_passage_text(passage) for passage in passages),
            touched_chunks=passages,
        )

    def _new_passages(self, passages: Sequence[RetrievedChunk]) -> tuple[RetrievedChunk, ...]:
        new_passages: list[RetrievedChunk] = []
        for passage in passages:
            already_found = passage.chunk_id in self._found or holds_whole_text(
                (*self._found.values(), *new_passages), passage
            )
            if not already_found:
                new_passages.append(passage)
        return tuple(new_passages[: self._passages_left])


def _passage_text(passage: RetrievedChunk) -> str:
    concept = passage.concept
    return (
        f"({passage.concept_path}) {concept.title or ''} "
        f"trust={concept.trust_tier} status={concept.status}\n"
        f"{prompt_text(passage)}"
    )

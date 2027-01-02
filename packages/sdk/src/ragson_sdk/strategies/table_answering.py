from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from ragson_sdk.answering.base import AnswerGenerator
from ragson_sdk.answering.prompts import answer_prompt_request
from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.errors import ProviderAccountPausedError, ProviderRateLimitError
from ragson_sdk.core.logging import get_logger
from ragson_sdk.knowledge.concept_lookup import ConceptLookup
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.language_models.errors import LanguageModelRequestError
from ragson_sdk.language_models.schemas import ToolCall, ToolSpec
from ragson_sdk.strategies.agent_toolbox import AgentToolbox
from ragson_sdk.strategies.agent_tools.base import AgentToolContext, AgentToolOutput, failed_output
from ragson_sdk.strategies.agent_tools.query_table import QUERY_TABLE_TOOL_NAME, QueryTableTool
from ragson_sdk.strategies.answering_step import ANSWER_STEP_NAME, answer_with
from ragson_sdk.strategies.audit import answer_stage
from ragson_sdk.strategies.rag_strategies.just_grep_prompts import ForcedAnswerPrompt
from ragson_sdk.strategies.run import StrategyRun
from ragson_sdk.strategies.schemas import DEFAULT_AGENT_MAX_QUERY_ROWS, RAGQuery, StrategyOutcome
from ragson_sdk.strategies.tool_loop import ToolLoop, run_tool_loop
from ragson_sdk.tables.base import TableStore
from ragson_sdk.tables.extraction import is_table_of_asset
from ragson_sdk.tables.profile_text import table_id_of_card

QUERY_TABLE_STEP_NAME = f"answer.tool:{QUERY_TABLE_TOOL_NAME}"
TABLES_SKIPPED_STEP_NAME = "answer.tables_skipped"
CARD_GUIDANCE = (
    'A passage that starts with "Table" and a table id is the card of a table: its columns, their '
    "ranges and a few sample rows. The table holds more rows than its card shows. For a count, a "
    "sum, a filter or a value that the card does not state, query that table, then cite the path "
    "of the card. Never count or sum the sample rows. When the passages already answer the "
    "question, do not use this tool."
)
NO_TABLE_QUERY_LEFT = "No table query is left. Answer with the evidence you have."

logger = get_logger(__name__)


@dataclass(frozen=True, slots=True)
class TableAnswering:
    """What the answer model needs to query the tables whose cards a search finds."""

    language_model: LanguageModel
    table_store: TableStore
    concept_lookup: ConceptLookup
    # Every table that the filter of the question allows, found or not.
    table_ids: Mapping[str, tuple[str, ...]]
    max_queries: int
    temperature: float | None
    approach_text: str = ""


class FoundTables:
    """The query_table tool, open only for the tables whose card a search found."""

    def __init__(self, answering: TableAnswering, query: RAGQuery, run: StrategyRun) -> None:
        self._answering = answering
        self._run = run
        self._context = AgentToolContext(
            knowledge_base_ids=query.knowledge_base_ids, concept_filter=query.concept_filter
        )
        self._found: dict[str, tuple[str, ...]] = {}
        self._reads: dict[str, RetrievedChunk] = {}
        self._queries_made = 0

    @property
    def reads(self) -> tuple[RetrievedChunk, ...]:
        return tuple(self._reads.values())

    @property
    def queries_made(self) -> int:
        return self._queries_made

    @property
    def has_turns_left(self) -> bool:
        return bool(self._found) and self._queries_made < self._answering.max_queries

    async def open_cards_of(self, passages: Sequence[RetrievedChunk]) -> None:
        for passage in passages:
            table_id = table_id_of_card(passage.text)
            stored = self._answering.table_ids.get(passage.knowledge_base_id, ())
            found = self._found.get(passage.knowledge_base_id, ())
            if table_id is None or table_id not in stored or table_id in found:
                continue
            if await self._is_table_of(passage, table_id):
                self._found[passage.knowledge_base_id] = (*found, table_id)

    async def _is_table_of(self, passage: RetrievedChunk, table_id: str) -> bool:
        """Any document can hold the first line of a card, so the file must own the table."""
        concepts = await self._answering.concept_lookup.concepts_of((passage.knowledge_base_id,))
        return any(
            located.concept.path == passage.concept_path
            and located.concept.asset_path is not None
            and is_table_of_asset(table_id, located.concept.asset_path)
            for located in concepts
        )

    def tool_specs(self) -> tuple[ToolSpec, ...]:
        if not self._found:
            return ()
        spec = self._tool().spec()
        return (spec.model_copy(update={"description": f"{CARD_GUIDANCE} {spec.description}"}),)

    async def reply(self, call: ToolCall) -> AgentToolOutput:
        if call.name != QUERY_TABLE_TOOL_NAME or not self._found:
            return failed_output(f"unknown tool: {call.name}")
        if not self.has_turns_left:
            return AgentToolOutput(text=NO_TABLE_QUERY_LEFT)
        self._queries_made += 1
        toolbox = AgentToolbox(tools=(self._tool(),), context=self._context)
        with self._run.stage(QUERY_TABLE_STEP_NAME, input=call.arguments) as stage:
            tool_output = await toolbox.execute(call)
            stage.detail({"arguments": call.arguments, "result": tool_output.text})
        self._run.audit_tool_call(
            call.arguments, tool_output.touched_chunks, error=tool_output.error
        )
        self._reads.update({read.chunk_id: read for read in tool_output.touched_chunks})
        return tool_output

    def _tool(self) -> QueryTableTool:
        return QueryTableTool(
            table_store=self._answering.table_store,
            table_ids=self._found,
            max_rows=DEFAULT_AGENT_MAX_QUERY_ROWS,
        )


async def answer_from_passages(
    answering: TableAnswering | None,
    answer_generator: AnswerGenerator,
    query: RAGQuery,
    passages: Sequence[RetrievedChunk],
    run: StrategyRun,
) -> StrategyOutcome:
    """One call, or a few when a passage is the card of a table that the model can query."""
    if answering is None:
        return await answer_with(answer_generator, query, passages, run)
    tables = FoundTables(answering, query, run)
    await tables.open_cards_of(passages)
    if not tables.has_turns_left:
        return await answer_with(answer_generator, query, passages, run)
    try:
        return await _answer_with_tables(answering, answer_generator, query, passages, tables, run)
    except (ProviderRateLimitError, ProviderAccountPausedError):
        raise
    except LanguageModelRequestError as error:
        model_accepts_tools = tables.queries_made > 0
        if model_accepts_tools:
            raise
        # Some models refuse a request that holds tools, and no catalog knows them all.
        logger.warning("table_answer_refused", model=answer_generator.model_name, error=str(error))
        run.step(TABLES_SKIPPED_STEP_NAME, {"reason": str(error)})
        return await answer_with(answer_generator, query, passages, run)


async def _answer_with_tables(
    answering: TableAnswering,
    answer_generator: AnswerGenerator,
    query: RAGQuery,
    passages: Sequence[RetrievedChunk],
    tables: FoundTables,
    run: StrategyRun,
) -> StrategyOutcome:
    prompt = answer_generator.answer_prompt()
    prompt_request = answer_prompt_request(query.query, passages)
    outcome = await run_tool_loop(
        ToolLoop(
            language_model=answering.language_model,
            prompt_name=prompt.name.value,
            prompt_version=prompt.version(prompt_request),
            max_turns=answering.max_queries,
            turn_temperature=answering.temperature,
            answer_temperature=answering.temperature,
            forced_answer_prompt=ForcedAnswerPrompt(approach_text=answering.approach_text),
        ),
        question=query.query,
        messages=list(prompt.messages(prompt_request)),
        tools=tables,
        run=run,
    )
    answer = answer_generator.answer_text(outcome.answer)
    run.step(ANSWER_STEP_NAME, {"passages": len(passages), "table_queries": tables.queries_made})
    run.audit_stage(
        answer_stage(ANSWER_STEP_NAME, answer, latency_ms=None, evidence=(*passages, *tables.reads))
    )
    return StrategyOutcome(answer=answer, chunks=tuple(passages), tool_reads=tables.reads)

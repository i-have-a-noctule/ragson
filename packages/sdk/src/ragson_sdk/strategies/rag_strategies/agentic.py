from collections.abc import Sequence
from dataclasses import dataclass
from typing import ClassVar, override

from ragson_sdk.core.ranking import ranked_by_relevance
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.language_models.schemas import ToolCall
from ragson_sdk.query_enrichment.chain import QueryEnrichmentChain
from ragson_sdk.query_enrichment.schemas import EnrichmentTechnique
from ragson_sdk.strategies.agent_tools.base import (
    NO_EXTRA_GUIDANCE,
    AgentTool,
    AgentToolContext,
    AgentToolOutput,
)
from ragson_sdk.strategies.agent_tools.follow_links import FOLLOW_LINKS_TOOL_NAME
from ragson_sdk.strategies.agent_tools.search import SEARCH_TOOL_NAME
from ragson_sdk.strategies.agentic_toolbox import AgenticToolbox
from ragson_sdk.strategies.audit import answer_stage
from ragson_sdk.strategies.base import RAGStrategy
from ragson_sdk.strategies.pipeline import VECTOR, ModelCallSpec, PipelineStageSpec
from ragson_sdk.strategies.rag_strategies.agentic_prompts import (
    AgentNavigationPrompt,
    AgentNavigationWithoutGraphPrompt,
    ForcedAnswerPrompt,
    NavigationRequest,
)
from ragson_sdk.strategies.run import StrategyRun
from ragson_sdk.strategies.schemas import AgenticParameters, RAGQuery, StrategyOutcome
from ragson_sdk.strategies.tool_loop import ToolLoop, run_tool_loop
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.tracing.payloads import clip_text

AGENT_DONE_STEP_NAME = "agent.done"

AGENT_TURN = PipelineStageSpec(
    id="agent",
    label="Agent turn",
    kind="model",
    model_call=ModelCallSpec(
        role="per_turn",
        does="Reads the evidence so far and calls a tool, or answers.",
        repeats_parameter="max_iterations",
    ),
    parameter_names=("max_iterations", "agent_turn_temperature"),
)
AGENT_TOOLS = PipelineStageSpec(
    id="tools",
    label="Search, read, follow links, query tables",
    kind="retrieval",
    parameter_names=(
        "search_result_count",
        "retriever_candidate_count",
        "vector_candidate_count",
        "lexical_candidate_count",
        *VECTOR.parameter_names,
        "rank_fusion",
        "rank_fusion_smoothing_constant",
        "semantic_fusion_weight",
        "lexical_fusion_weight",
        "lexical_text_weight",
        "lexical_heading_weight",
        "lexical_title_weight",
        "max_tool_result_characters",
        "read_document_tool",
        "query_table_tool",
        "max_query_rows",
    ),
)
FORCED_ANSWER = PipelineStageSpec(
    id="answer",
    label="Forced answer",
    kind="model",
    model_call=ModelCallSpec(
        role="at_turn_cap",
        does="Only when the turn cap is reached: answers with the evidence gathered.",
    ),
    parameter_names=("answer_temperature",),
)


class AgenticRAGStrategy(RAGStrategy):
    name = "agentic"
    label = "Agentic"
    short_label = "Agentic"
    description = (
        "An agent decides what to search, which concepts and documents to read, "
        "which links to follow and which tables to query. Search reads the index of the "
        "contender; the reading tools (read concept, read document, query table, follow links) "
        "read the knowledge base as it is now, not the index. Every tool keeps the retrieval "
        "scope of the contender."
    )
    pipeline = ((AGENT_TURN,), (AGENT_TOOLS,), (FORCED_ANSWER,))
    supported_enrichments: ClassVar[frozenset[EnrichmentTechnique]] = frozenset(
        {EnrichmentTechnique.REWRITING}
    )

    def __init__(
        self,
        *,
        language_model: LanguageModel,
        tools: Sequence[AgentTool],
        parameters: AgenticParameters,
        question_enrichment: QueryEnrichmentChain | None = None,
        approach_text: str = "",
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._language_model = language_model
        self._tools = tuple(tools)
        self._parameters = parameters
        self._question_enrichment = question_enrichment
        can_follow_links = any(tool.name == FOLLOW_LINKS_TOOL_NAME for tool in self._tools)
        navigation_prompt_class = (
            AgentNavigationPrompt if can_follow_links else AgentNavigationWithoutGraphPrompt
        )
        self._navigation_prompt = navigation_prompt_class(approach_text=approach_text)
        self._forced_answer_prompt = ForcedAnswerPrompt(approach_text=approach_text)

    @property
    @override
    def model_name(self) -> str:
        return self._language_model.model_name

    @override
    async def _execute(self, query: RAGQuery, run: StrategyRun) -> StrategyOutcome:
        suggested_query = await self._suggested_query(query.query, run)
        toolbox = AgenticToolbox(
            tools=self._tools,
            context=AgentToolContext(
                knowledge_base_ids=query.knowledge_base_ids,
                index_id=query.index_id,
                concept_filter=query.concept_filter,
                max_result_characters=self._parameters.max_tool_result_characters,
            ),
        )
        navigation_prompt_request = NavigationRequest(
            question=query.query,
            max_tool_turns=self._parameters.max_iterations,
            tool_guidance=tuple(
                tool.guidance for tool in self._tools if tool.guidance != NO_EXTRA_GUIDANCE
            ),
            suggested_query=suggested_query,
        )
        loop = ToolLoop(
            language_model=self._language_model,
            tool_specs=toolbox.tool_specs(),
            prompt_name=self._navigation_prompt.name.value,
            prompt_version=self._navigation_prompt.version(navigation_prompt_request),
            max_turns=self._parameters.max_iterations,
            turn_temperature=self._parameters.agent_turn_temperature,
            answer_temperature=self._parameters.answer_temperature,
            forced_answer_prompt=self._forced_answer_prompt,
        )
        outcome = await run_tool_loop(
            loop,
            question=query.query,
            messages=list(self._navigation_prompt.messages(navigation_prompt_request)),
            tools=_AgentToolCalls(
                toolbox=toolbox,
                run=run,
                max_result_characters=self._parameters.max_tool_result_characters,
            ),
            run=run,
        )
        with run.stage(AGENT_DONE_STEP_NAME) as stage:
            stage.detail(
                {"stop_reason": outcome.stop_reason, "touched": len(toolbox.touched_chunks)}
            )
        run.audit_stage(
            answer_stage(
                AGENT_DONE_STEP_NAME,
                outcome.answer,
                latency_ms=None,
                evidence=toolbox.touched_chunks,
            )
        )
        found_by_search = [
            chunk for chunk in toolbox.touched_chunks if chunk.signals.found_by == SEARCH_TOOL_NAME
        ]
        return StrategyOutcome(
            answer=outcome.answer,
            chunks=ranked_by_relevance(found_by_search),
            tool_reads=tuple(
                chunk
                for chunk in toolbox.touched_chunks
                if chunk.signals.found_by != SEARCH_TOOL_NAME
            ),
            refused=not toolbox.touched_chunks,
        )

    async def _suggested_query(self, question: str, run: StrategyRun) -> str | None:
        """The rewritten question, offered to the agent as a search query when rewriting is on."""
        if self._question_enrichment is None:
            return None
        outcome = await self._question_enrichment.run(question=question, available_root_folders=())
        run.record_enrichment(outcome, route_widened=False)
        return outcome.plan.search_queries[0]


@dataclass(frozen=True, slots=True)
class _AgentToolCalls:
    toolbox: AgenticToolbox
    run: StrategyRun
    max_result_characters: int
    has_turns_left: bool = True

    async def reply(self, call: ToolCall) -> AgentToolOutput:
        with self.run.stage(f"agent.tool:{call.name}", input=call.arguments) as stage:
            tool_output = await self.toolbox.execute(call)
            stage.detail(
                {
                    "arguments": call.arguments,
                    "result": clip_text(tool_output.text, self.max_result_characters),
                }
            )
        self.run.audit_tool_call(call.arguments, tool_output.touched_chunks)
        return tool_output

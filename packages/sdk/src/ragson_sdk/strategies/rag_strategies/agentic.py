from collections.abc import Sequence
from time import perf_counter
from typing import ClassVar, Literal, override

from ragson_sdk.answering.schemas import SentPrompt
from ragson_sdk.core.latency import elapsed_milliseconds_since, measure_latency, record_latency
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.language_models.schemas import ChatMessage, CompletionRequest, ToolCall
from ragson_sdk.query_enrichment.chain import QueryEnrichmentChain
from ragson_sdk.query_enrichment.schemas import EnrichmentTechnique
from ragson_sdk.strategies.agent_tools.base import NO_EXTRA_GUIDANCE, AgentTool, AgentToolContext
from ragson_sdk.strategies.agent_tools.follow_links import FOLLOW_LINKS_TOOL_NAME
from ragson_sdk.strategies.agentic_toolbox import AgenticToolbox
from ragson_sdk.strategies.audit import answer_stage, prompt_stage
from ragson_sdk.strategies.base import RAGStrategy
from ragson_sdk.strategies.pipeline import ModelCallSpec, PipelineStageSpec
from ragson_sdk.strategies.rag_strategies.agentic_prompts import (
    AgentNavigationPrompt,
    AgentNavigationWithoutGraphPrompt,
    ForcedAnswerPrompt,
    ForcedAnswerRequest,
    NavigationRequest,
)
from ragson_sdk.strategies.run import StrategyRun
from ragson_sdk.strategies.schemas import AgenticParameters, RAGQuery, StrategyOutcome
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.tracing.payloads import clip_text

AgentStopReason = Literal["iteration_cap", "model_answered"]

STOP_REASON_ITERATION_CAP: AgentStopReason = "iteration_cap"
STOP_REASON_MODEL_ANSWERED: AgentStopReason = "model_answered"
NAVIGATION_MESSAGE_COUNT = 2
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
        "which links to follow and which tables to query."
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
        agent_question = await self._agent_question(query.query, run)
        toolbox = AgenticToolbox(
            tools=self._tools,
            context=AgentToolContext(
                knowledge_base_ids=query.knowledge_base_ids,
                index_id=query.index_id,
                concept_filter=query.concept_filter,
            ),
            max_tool_result_characters=self._parameters.max_tool_result_characters,
        )
        navigation_prompt_request = NavigationRequest(
            question=agent_question,
            max_tool_turns=self._parameters.max_iterations,
            tool_guidance=tuple(
                tool.guidance for tool in self._tools if tool.guidance != NO_EXTRA_GUIDANCE
            ),
        )
        messages = list(self._navigation_prompt.messages(navigation_prompt_request))
        prompt_version = self._navigation_prompt.version(navigation_prompt_request)
        run.audit_stage(
            prompt_stage(
                SentPrompt(
                    prompt_name=self._navigation_prompt.name.value,
                    prompt_version=prompt_version,
                    data=messages[-1].content or "",
                )
            )
        )
        stop_reason, answer = await self._run_agent_loop(messages, toolbox, run, prompt_version)
        if stop_reason == STOP_REASON_ITERATION_CAP:
            answer = await self._force_final_answer(agent_question, messages, run)
        with run.stage(AGENT_DONE_STEP_NAME) as stage:
            stage.detail({"stop_reason": stop_reason, "touched": len(toolbox.touched_chunks)})
        run.audit_stage(answer_stage(AGENT_DONE_STEP_NAME, answer, latency_ms=None))
        return StrategyOutcome(answer=answer, chunks=toolbox.touched_chunks)

    async def _agent_question(self, question: str, run: StrategyRun) -> str:
        """The question the agent works on: the rewritten one when rewriting is on."""
        if self._question_enrichment is None:
            return question
        outcome = await self._question_enrichment.run(question=question, available_root_folders=())
        run.record_enrichment(outcome, route_widened=False)
        return outcome.plan.search_queries[0]

    async def _run_agent_loop(
        self,
        messages: list[ChatMessage],
        toolbox: AgenticToolbox,
        run: StrategyRun,
        prompt_version: str,
    ) -> tuple[AgentStopReason, str]:
        for _ in range(self._parameters.max_iterations):
            turn_started = perf_counter()
            completion = await self._language_model.complete(
                CompletionRequest(
                    messages=tuple(messages),
                    tools=toolbox.tool_specs(),
                    prompt_name=self._navigation_prompt.name.value,
                    prompt_version=prompt_version,
                    temperature=self._parameters.agent_turn_temperature,
                )
            )
            run.add_usage(completion.usage)
            if not completion.tool_calls:
                record_latency("answer_generation", elapsed_milliseconds_since(turn_started))
                return STOP_REASON_MODEL_ANSWERED, completion.text
            record_latency("agent_reasoning", elapsed_milliseconds_since(turn_started))
            messages.append(
                ChatMessage(
                    role="assistant", content=completion.content, tool_calls=completion.tool_calls
                )
            )
            await self._run_tool_calls(toolbox, run, messages, completion.tool_calls)
        return STOP_REASON_ITERATION_CAP, ""

    async def _run_tool_calls(
        self,
        toolbox: AgenticToolbox,
        run: StrategyRun,
        messages: list[ChatMessage],
        tool_calls: Sequence[ToolCall],
    ) -> None:
        for call in tool_calls:
            with run.stage(f"agent.tool:{call.name}", input=call.arguments) as stage:
                tool_output = await toolbox.execute(call)
                stage.detail(
                    {
                        "arguments": call.arguments,
                        "result": clip_text(
                            tool_output.text, self._parameters.max_tool_result_characters
                        ),
                    }
                )
            run.audit_tool_call(call.arguments, tool_output.touched_chunks)
            messages.append(
                ChatMessage(role="tool", tool_call_id=call.call_id, content=tool_output.text)
            )

    async def _force_final_answer(
        self, question: str, messages: list[ChatMessage], run: StrategyRun
    ) -> str:
        conversation_after_the_question = tuple(messages[NAVIGATION_MESSAGE_COUNT:])
        forced_request = ForcedAnswerRequest(
            question=question, messages=conversation_after_the_question
        )
        completion_request = self._forced_answer_prompt.completion_request(
            forced_request, temperature=self._parameters.answer_temperature
        )
        run.audit_stage(prompt_stage(SentPrompt.of(completion_request)))
        with measure_latency("answer_generation"):
            completion = await self._language_model.complete(completion_request)
        run.add_usage(completion.usage)
        return completion.text

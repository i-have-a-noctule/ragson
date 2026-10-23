from collections.abc import Sequence
from time import perf_counter
from typing import Literal

from typing_extensions import override

from rag_sdk.core.latency import elapsed_milliseconds_since, measure_latency, record_latency
from rag_sdk.graph_stores.base import GraphStore
from rag_sdk.knowledge.concept_lookup import ConceptLookup
from rag_sdk.language_models.base import LanguageModel
from rag_sdk.language_models.schemas import ChatMessage, CompletionRequest, ToolCall
from rag_sdk.retrieval.base import Retriever
from rag_sdk.strategies.agentic_toolbox import AgenticToolbox
from rag_sdk.strategies.base import RAGStrategy
from rag_sdk.strategies.rag_strategies.agentic_prompts import (
    AgentNavigationPrompt,
    AgentNavigationWithoutGraphPrompt,
    ConversationRequest,
    ForcedAnswerPrompt,
)
from rag_sdk.strategies.run import StrategyRun
from rag_sdk.strategies.schemas import AgenticParameters, RAGQuery, StrategyOutcome
from rag_sdk.tracing.base import TracingRuntime
from rag_sdk.tracing.payloads import clip_text

AgentStopReason = Literal["iteration_cap", "model_answered"]

STOP_REASON_ITERATION_CAP: AgentStopReason = "iteration_cap"
STOP_REASON_MODEL_ANSWERED: AgentStopReason = "model_answered"


class AgenticRAGStrategy(RAGStrategy):
    name = "agentic"

    def __init__(
        self,
        *,
        language_model: LanguageModel,
        search_retriever: Retriever,
        concept_lookup: ConceptLookup,
        graph_store: GraphStore | None,
        parameters: AgenticParameters,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._language_model = language_model
        self._search_retriever = search_retriever
        self._concept_lookup = concept_lookup
        self._graph_store = graph_store
        self._parameters = parameters
        self._navigation_prompt = (
            AgentNavigationPrompt()
            if graph_store is not None
            else AgentNavigationWithoutGraphPrompt()
        )
        self._forced_answer_prompt = ForcedAnswerPrompt()

    @property
    @override
    def model_name(self) -> str:
        return self._language_model.model_name

    @override
    def _execute(self, query: RAGQuery, run: StrategyRun) -> StrategyOutcome:
        toolbox = AgenticToolbox(
            search_retriever=self._search_retriever,
            concept_lookup=self._concept_lookup,
            graph_store=self._graph_store,
            knowledge_base_ids=query.knowledge_base_ids,
            index_id=query.index_id,
            concept_filter=query.concept_filter,
            search_result_count=self._parameters.search_result_count,
            max_tool_result_characters=self._parameters.max_tool_result_characters,
        )
        navigation_prompt_request = ConversationRequest(question=query.query, messages=())
        messages: list[ChatMessage] = [
            ChatMessage.user(self._navigation_prompt.generate(navigation_prompt_request)),
        ]
        stop_reason, answer = self._run_agent_loop(messages, toolbox, run)
        if stop_reason == STOP_REASON_ITERATION_CAP:
            answer = self._force_final_answer(query.query, messages, run)
        with run.stage("agent.done") as stage:
            stage.detail({"stop_reason": stop_reason, "touched": len(toolbox.touched_chunks)})
        return StrategyOutcome(answer=answer, chunks=toolbox.touched_chunks)

    def _run_agent_loop(
        self, messages: list[ChatMessage], toolbox: AgenticToolbox, run: StrategyRun
    ) -> tuple[AgentStopReason, str]:
        for _ in range(self._parameters.max_iterations):
            turn_started = perf_counter()
            completion = self._language_model.complete(
                CompletionRequest(
                    messages=tuple(messages),
                    tools=toolbox.tool_specs(),
                    prompt_name=self._navigation_prompt.name.value,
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
            self._run_tool_calls(toolbox, run, messages, completion.tool_calls)
        return STOP_REASON_ITERATION_CAP, ""

    def _run_tool_calls(
        self,
        toolbox: AgenticToolbox,
        run: StrategyRun,
        messages: list[ChatMessage],
        tool_calls: Sequence[ToolCall],
    ) -> None:
        for call in tool_calls:
            with run.stage(f"agent.tool:{call.name}", input=call.arguments) as stage:
                tool_output = toolbox.execute(call)
                stage.detail(
                    {
                        "arguments": call.arguments,
                        "result": clip_text(
                            tool_output, self._parameters.max_tool_result_characters
                        ),
                    }
                )
            messages.append(
                ChatMessage(role="tool", tool_call_id=call.call_id, content=tool_output)
            )

    def _force_final_answer(
        self, question: str, messages: list[ChatMessage], run: StrategyRun
    ) -> str:
        conversation_without_navigation_prompt = tuple(messages[1:])
        forced_request = ConversationRequest(
            question=question, messages=conversation_without_navigation_prompt
        )
        with measure_latency("answer_generation"):
            completion = self._language_model.complete(
                CompletionRequest(
                    messages=(
                        ChatMessage.user(self._forced_answer_prompt.generate(forced_request)),
                    ),
                    prompt_name=self._forced_answer_prompt.name.value,
                )
            )
        run.add_usage(completion.usage)
        return completion.text

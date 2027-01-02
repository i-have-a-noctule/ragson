from collections.abc import Sequence
from dataclasses import dataclass
from time import perf_counter
from typing import Literal, Protocol

from ragson_sdk.answering.schemas import SentPrompt
from ragson_sdk.core.latency import elapsed_milliseconds_since, measure_latency, record_latency
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.language_models.errors import MalformedToolArgumentsError
from ragson_sdk.language_models.schemas import ChatMessage, CompletionRequest, ToolCall, ToolSpec
from ragson_sdk.strategies.agent_tools.base import AgentToolOutput
from ragson_sdk.strategies.audit import prompt_stage
from ragson_sdk.strategies.rag_strategies.just_grep_prompts import (
    ForcedAnswerPrompt,
    ForcedAnswerRequest,
)
from ragson_sdk.strategies.run import StrategyRun

ToolLoopStop = Literal["iteration_cap", "model_answered"]

STOP_REASON_ITERATION_CAP: ToolLoopStop = "iteration_cap"
STOP_REASON_MODEL_ANSWERED: ToolLoopStop = "model_answered"
MAXIMUM_TOOL_CALLS_PER_TURN = 8
TOO_MANY_TOOL_CALLS = "not run: too many tool calls in one turn"
MALFORMED_ARGUMENTS_HINT = "Call the tool again with JSON arguments."
# Every message after the system message: the first user message stays, because some providers
# (Anthropic) refuse a conversation whose first message is not the user's.
CONVERSATION_START = 1


class ToolRunner(Protocol):
    @property
    def has_turns_left(self) -> bool: ...

    def tool_specs(self) -> tuple[ToolSpec, ...]:
        """The tools of the next turn: a result can open another one."""
        ...

    async def reply(self, call: ToolCall) -> AgentToolOutput: ...


@dataclass(frozen=True, slots=True)
class ToolLoop:
    """A model that calls tools turn after turn, then answers; at the cap, a forced answer."""

    language_model: LanguageModel
    prompt_name: str
    prompt_version: str
    max_turns: int
    turn_temperature: float | None
    answer_temperature: float | None
    forced_answer_prompt: ForcedAnswerPrompt


@dataclass(frozen=True, slots=True)
class ToolLoopOutcome:
    answer: str
    stop_reason: ToolLoopStop


async def run_tool_loop(
    loop: ToolLoop,
    *,
    question: str,
    messages: list[ChatMessage],
    tools: ToolRunner,
    run: StrategyRun,
) -> ToolLoopOutcome:
    run.audit_stage(
        prompt_stage(
            SentPrompt(
                prompt_name=loop.prompt_name,
                prompt_version=loop.prompt_version,
                data=messages[-1].content or "",
            )
        )
    )
    for _turn in range(loop.max_turns):
        if not tools.has_turns_left:
            break
        turn_started = perf_counter()
        try:
            completion = await loop.language_model.complete(
                CompletionRequest(
                    messages=tuple(messages),
                    tools=tools.tool_specs(),
                    prompt_name=loop.prompt_name,
                    prompt_version=loop.prompt_version,
                    temperature=loop.turn_temperature,
                )
            )
        except MalformedToolArgumentsError as error:
            messages.append(ChatMessage.user(f"{error}. {MALFORMED_ARGUMENTS_HINT}"))
            continue
        run.add_usage(completion.usage)
        if not completion.tool_calls:
            record_latency("answer_generation", elapsed_milliseconds_since(turn_started))
            return ToolLoopOutcome(answer=completion.text, stop_reason=STOP_REASON_MODEL_ANSWERED)
        record_latency("agent_reasoning", elapsed_milliseconds_since(turn_started))
        messages.append(
            ChatMessage(
                role="assistant", content=completion.content, tool_calls=completion.tool_calls
            )
        )
        await _answer_tool_calls(completion.tool_calls, tools, messages, run)
    answer = await _forced_answer(loop, question, messages, run)
    return ToolLoopOutcome(answer=answer, stop_reason=STOP_REASON_ITERATION_CAP)


async def _answer_tool_calls(
    tool_calls: Sequence[ToolCall],
    tools: ToolRunner,
    messages: list[ChatMessage],
    run: StrategyRun,
) -> None:
    for position, call in enumerate(tool_calls):
        if position >= MAXIMUM_TOOL_CALLS_PER_TURN:
            reply_text = TOO_MANY_TOOL_CALLS
        else:
            reply_text = (await tools.reply(call)).text
        messages.append(ChatMessage(role="tool", tool_call_id=call.call_id, content=reply_text))


async def _forced_answer(
    loop: ToolLoop, question: str, messages: Sequence[ChatMessage], run: StrategyRun
) -> str:
    completion_request = loop.forced_answer_prompt.conversation_request(
        ForcedAnswerRequest(question=question, messages=tuple(messages[CONVERSATION_START:])),
        temperature=loop.answer_temperature,
    )
    run.audit_stage(prompt_stage(SentPrompt.of(completion_request)))
    with measure_latency("answer_generation"):
        completion = await loop.language_model.complete(completion_request)
    run.add_usage(completion.usage)
    return completion.text

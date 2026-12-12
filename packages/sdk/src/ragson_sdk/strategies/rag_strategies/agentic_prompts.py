import json
from collections.abc import Sequence
from typing import override

from ragson_sdk.answering.contract import REFUSAL_SENTENCE
from ragson_sdk.answering.prompts import AnswerInstructionPrompt
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.language_models.schemas import ChatMessage
from ragson_sdk.prompts.schemas import PromptName

AGENT_RULES = """Stop rule: stop when each part of the question has a cited passage, or when two \
searches with different words find nothing new. Then answer directly, WITHOUT calling any more \
tools.
Budget: the user message gives the maximum number of tool turns. Answer before you reach the \
limit."""

NAVIGATION_ROLE_LINE = "You are a research agent navigating an OKF knowledge base."

NAVIGATION_MECHANICS = (
    "You have tools: hybrid search over chunks, reading a full concept, and following\n"
    "knowledge-graph links between concepts.\n"
    "Strategy: search first, then read the most promising concepts and follow links\n"
    "to related ones when the snippets are not enough.\n"
    f"{AGENT_RULES}"
)

NAVIGATION_MECHANICS_NO_GRAPH = (
    "You have tools: hybrid search over chunks and reading a full concept.\n"
    "Strategy: search first, then read the most promising concepts when the snippets are not "
    "enough.\n"
    f"{AGENT_RULES}"
)

FORCED_ANSWER_ROLE_LINE = f"""Answer the question with the evidence already gathered in the \
conversation. If the evidence does not answer the question, write the refusal sentence \
"{REFUSAL_SENTENCE}" Do not guess."""

CONVERSATION_SEPARATOR = "\n\n"
MORE_TOOLS_HEADER = "More tools:"


class NavigationRequest(FrozenModel):
    question: str
    max_tool_turns: int
    tool_guidance: tuple[str, ...] = ()


class ForcedAnswerRequest(FrozenModel):
    question: str
    messages: tuple[ChatMessage, ...]


def _with_tool_guidance(instruction: str, tool_guidance: Sequence[str]) -> str:
    if not tool_guidance:
        return instruction
    guidance_lines = "\n".join(f"- {line}" for line in tool_guidance)
    return f"{instruction}\n{MORE_TOOLS_HEADER}\n{guidance_lines}"


def _conversation_transcript(messages: Sequence[ChatMessage]) -> str:
    return CONVERSATION_SEPARATOR.join(
        f"{message.role}: {_message_text(message)}" for message in messages
    )


def _message_text(message: ChatMessage) -> str:
    lines = [message.content or ""]
    lines.extend(
        f"[called {call.name} with arguments {json.dumps(call.arguments, ensure_ascii=False)}]"
        for call in message.tool_calls
    )
    return "\n".join(lines)


class AgentNavigationPrompt(AnswerInstructionPrompt):
    name = PromptName.AGENTIC_NAVIGATE
    shows_date = True
    role_line = NAVIGATION_ROLE_LINE
    mechanics = NAVIGATION_MECHANICS

    @override
    def _instruction(self, request: FrozenModel) -> str:
        prompt_request = NavigationRequest.model_validate(request)
        return _with_tool_guidance(super()._instruction(request), prompt_request.tool_guidance)

    @override
    def _data(self, request: FrozenModel) -> str:
        prompt_request = NavigationRequest.model_validate(request)
        return (
            f"Question: {prompt_request.question}\n\n"
            f"Tool turns: at most {prompt_request.max_tool_turns}."
        )


class AgentNavigationWithoutGraphPrompt(AgentNavigationPrompt):
    name = PromptName.AGENTIC_NAVIGATE_WITHOUT_GRAPH
    mechanics = NAVIGATION_MECHANICS_NO_GRAPH


class ForcedAnswerPrompt(AnswerInstructionPrompt):
    name = PromptName.ANSWER_FORCED
    shows_date = True
    role_line = FORCED_ANSWER_ROLE_LINE

    @override
    def _data(self, request: FrozenModel) -> str:
        prompt_request = ForcedAnswerRequest.model_validate(request)
        transcript = _conversation_transcript(prompt_request.messages)
        return f"Question: {prompt_request.question}\n\nConversation so far:\n{transcript}"

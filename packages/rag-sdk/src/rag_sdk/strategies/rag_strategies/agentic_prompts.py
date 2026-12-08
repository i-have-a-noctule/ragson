import json
from collections.abc import Sequence
from typing import override

from rag_sdk.answering.contract import ANSWER_CONTRACT, REFUSAL_SENTENCE
from rag_sdk.core.schemas import FrozenModel
from rag_sdk.language_models.schemas import ChatMessage
from rag_sdk.prompts.base import Prompt
from rag_sdk.prompts.schemas import PromptName

AGENT_RULES = f"""Stop rule: stop when each part of the question has a cited passage, or when two \
searches with different words find nothing new. Then answer directly, WITHOUT calling any more \
tools.
Budget: the user message gives the maximum number of tool turns. Answer before you reach the limit.
{ANSWER_CONTRACT}"""

NAVIGATION_INSTRUCTION = f"""You are a research agent navigating an OKF knowledge base.
You have tools: hybrid search over chunks, reading a full concept, and following
knowledge-graph links between concepts.
Strategy: search first, then read the most promising concepts and follow links
to related ones when the snippets are not enough.
{AGENT_RULES}"""

NAVIGATION_INSTRUCTION_NO_GRAPH = f"""You are a research agent navigating an OKF knowledge base.
You have tools: hybrid search over chunks and reading a full concept.
Strategy: search first, then read the most promising concepts when the snippets are not enough.
{AGENT_RULES}"""

FORCED_ANSWER_INSTRUCTION = f"""Answer the question with the evidence already gathered in the \
conversation. If the evidence does not answer the question, write the refusal sentence \
"{REFUSAL_SENTENCE}" Do not guess.
{ANSWER_CONTRACT}"""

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


class AgentNavigationPrompt(Prompt):
    name = PromptName.AGENTIC_NAVIGATE
    shows_date = True
    navigation_instruction = NAVIGATION_INSTRUCTION

    @override
    def _instruction(self, request: FrozenModel) -> str:
        prompt_request = NavigationRequest.model_validate(request)
        return _with_tool_guidance(self.navigation_instruction, prompt_request.tool_guidance)

    @override
    def _data(self, request: FrozenModel) -> str:
        prompt_request = NavigationRequest.model_validate(request)
        return (
            f"Question: {prompt_request.question}\n\n"
            f"Tool turns: at most {prompt_request.max_tool_turns}."
        )


class AgentNavigationWithoutGraphPrompt(AgentNavigationPrompt):
    name = PromptName.AGENTIC_NAVIGATE_WITHOUT_GRAPH
    navigation_instruction = NAVIGATION_INSTRUCTION_NO_GRAPH


class ForcedAnswerPrompt(Prompt):
    name = PromptName.ANSWER_FORCED
    shows_date = True

    @override
    def _instruction(self, request: FrozenModel) -> str:
        return FORCED_ANSWER_INSTRUCTION

    @override
    def _data(self, request: FrozenModel) -> str:
        prompt_request = ForcedAnswerRequest.model_validate(request)
        transcript = _conversation_transcript(prompt_request.messages)
        return f"Question: {prompt_request.question}\n\nConversation so far:\n{transcript}"

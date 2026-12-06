import json
from collections.abc import Sequence

from typing_extensions import override

from rag_sdk.core.schemas import FrozenModel
from rag_sdk.language_models.schemas import ChatMessage
from rag_sdk.prompts.base import Prompt
from rag_sdk.prompts.schemas import PromptName

NAVIGATION_INSTRUCTION = """You are a research agent navigating an OKF knowledge base.
You have tools: hybrid search over chunks, reading a full concept, and following
knowledge-graph links between concepts.
Strategy: search first, then read the most promising concepts and follow links
to related ones when the snippets are not enough.
Cite concept paths in brackets, like [concepts/hybrid.md], for every claim you use.
Reply in the same language as the question.
When you have enough evidence, answer directly WITHOUT calling any more tools."""

NAVIGATION_INSTRUCTION_NO_GRAPH = """You are a research agent navigating an OKF knowledge base.
You have tools: hybrid search over chunks and reading a full concept.
Strategy: search first, then read the most promising concepts when the snippets are not enough.
Cite concept paths in brackets, like [concepts/hybrid.md], for every claim you use.
Reply in the same language as the question.
When you have enough evidence, answer directly WITHOUT calling any more tools."""

FORCED_ANSWER_INSTRUCTION = (
    "Answer the question with the evidence already gathered in the conversation. "
    "Cite concept paths in brackets for every claim. Reply in the question's language."
)

CONVERSATION_SEPARATOR = "\n\n"
MORE_TOOLS_HEADER = "More tools:"


class ConversationRequest(FrozenModel):
    question: str
    messages: tuple[ChatMessage, ...]
    tool_guidance: tuple[str, ...] = ()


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

    @override
    def _render(self, request: FrozenModel) -> str:
        prompt_request = ConversationRequest.model_validate(request)
        instruction = _with_tool_guidance(NAVIGATION_INSTRUCTION, prompt_request.tool_guidance)
        return f"{instruction}\n\n{prompt_request.question}"


class AgentNavigationWithoutGraphPrompt(Prompt):
    name = PromptName.AGENTIC_NAVIGATE_WITHOUT_GRAPH

    @override
    def _render(self, request: FrozenModel) -> str:
        prompt_request = ConversationRequest.model_validate(request)
        instruction = _with_tool_guidance(
            NAVIGATION_INSTRUCTION_NO_GRAPH, prompt_request.tool_guidance
        )
        return f"{instruction}\n\n{prompt_request.question}"


class ForcedAnswerPrompt(Prompt):
    name = PromptName.ANSWER_FORCED

    @override
    def _render(self, request: FrozenModel) -> str:
        prompt_request = ConversationRequest.model_validate(request)
        transcript = _conversation_transcript(prompt_request.messages)
        return (
            f"{FORCED_ANSWER_INSTRUCTION}\n\nQuestion: {prompt_request.question}"
            f"\n\nConversation so far:\n{transcript}"
        )

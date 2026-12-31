from collections.abc import Sequence
from datetime import datetime
from typing import override

from ragson_sdk.answering.contract import REFUSAL_SENTENCE
from ragson_sdk.answering.prompts import AnswerInstructionPrompt
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.language_models.schemas import ChatMessage, CompletionRequest
from ragson_sdk.prompts.schemas import PromptName

AGENT_RULES = """Stop rule: stop when each part of the question has a cited passage, or when two \
greps with different words find nothing new. Then answer directly, WITHOUT calling any more \
tools.
Budget: the user message gives the maximum number of tool turns. Answer before you reach the \
limit."""

NAVIGATION_ROLE_LINE = "You are a research agent that searches a folder of text files."

GREP_MECHANICS = (
    "You have tools: grep searches the text of the files, glob lists files, read_file reads "
    "lines of one file.\n"
    "grep matches only the characters you write. Join synonyms, spellings and word forms with |. "
    "When a pattern finds nothing, try other words, then use glob to see which files exist.\n"
    "Read the lines around a match before you use it as evidence.\n"
)

NAVIGATION_MECHANICS = (
    f"{GREP_MECHANICS}Use follow_links to list the files linked to a file you read.\n{AGENT_RULES}"
)

NAVIGATION_MECHANICS_NO_GRAPH = f"{GREP_MECHANICS}{AGENT_RULES}"

FORCED_ANSWER_ROLE_LINE = f"""Answer the question with the evidence already gathered in the \
conversation. If the evidence does not answer the question, write the refusal sentence \
"{REFUSAL_SENTENCE}" Do not guess."""

MORE_TOOLS_HEADER = "More tools:"
ANSWER_NOW = "Answer the question now."


class NavigationRequest(FrozenModel):
    question: str
    max_tool_turns: int
    tool_guidance: tuple[str, ...] = ()
    suggested_query: str | None = None


class ForcedAnswerRequest(FrozenModel):
    question: str
    messages: tuple[ChatMessage, ...]


def _with_tool_guidance(instruction: str, tool_guidance: Sequence[str]) -> str:
    if not tool_guidance:
        return instruction
    guidance_lines = "\n".join(f"- {line}" for line in tool_guidance)
    return f"{instruction}\n{MORE_TOOLS_HEADER}\n{guidance_lines}"


class AgentNavigationPrompt(AnswerInstructionPrompt):
    name = PromptName.AGENT_NAVIGATE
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
        suggested_query_line = (
            f"Suggested search words: {prompt_request.suggested_query}\n\n"
            if prompt_request.suggested_query
            else ""
        )
        return (
            f"Question: {prompt_request.question}\n\n"
            f"{suggested_query_line}"
            f"Tool turns: at most {prompt_request.max_tool_turns}."
        )


class AgentNavigationWithoutGraphPrompt(AgentNavigationPrompt):
    name = PromptName.AGENT_NAVIGATE_WITHOUT_GRAPH
    mechanics = NAVIGATION_MECHANICS_NO_GRAPH


class ForcedAnswerPrompt(AnswerInstructionPrompt):
    name = PromptName.ANSWER_FORCED
    shows_date = True
    role_line = FORCED_ANSWER_ROLE_LINE

    @override
    def _data(self, request: FrozenModel) -> str:
        prompt_request = ForcedAnswerRequest.model_validate(request)
        return f"Question: {prompt_request.question}\n\n{ANSWER_NOW}"

    def conversation_request(
        self,
        request: ForcedAnswerRequest,
        *,
        now: datetime | None = None,
        temperature: float | None = None,
    ) -> CompletionRequest:
        """The conversation as real turns, so no passage text can pose as another turn."""
        return CompletionRequest(
            messages=(
                ChatMessage.system(self.instruction(request)),
                *request.messages,
                ChatMessage.user(self.data(request, now=now)),
            ),
            prompt_name=self.name.value,
            prompt_version=self.version(request),
            temperature=temperature,
        )

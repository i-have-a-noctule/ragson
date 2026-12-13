from collections.abc import Sequence

from pydantic import ValidationError

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.language_models.schemas import ToolCall, ToolSpec
from ragson_sdk.strategies.agent_tools.base import AgentTool, AgentToolContext, AgentToolOutput


class AgenticToolbox:
    def __init__(
        self,
        *,
        tools: Sequence[AgentTool],
        context: AgentToolContext,
        max_tool_result_characters: int,
    ) -> None:
        self._tools_by_name = {tool.name: tool for tool in tools}
        self._context = context
        self._max_tool_result_characters = max_tool_result_characters
        self._touched_chunks: dict[str, RetrievedChunk] = {}

    @property
    def touched_chunks(self) -> tuple[RetrievedChunk, ...]:
        return tuple(self._touched_chunks.values())

    def tool_specs(self) -> tuple[ToolSpec, ...]:
        return tuple(tool.spec() for tool in self._tools_by_name.values())

    async def execute(self, call: ToolCall) -> AgentToolOutput:
        tool = self._tools_by_name.get(call.name)
        if tool is None:
            return AgentToolOutput(text=f"unknown tool: {call.name}")
        try:
            tool_output = await tool.run(call.arguments, self._context)
        except ValidationError as error:
            return AgentToolOutput(text=f"invalid arguments for {call.name}: {error}")
        for chunk in tool_output.touched_chunks:
            self._touched_chunks.setdefault(chunk.chunk_id, chunk)
        return tool_output.model_copy(
            update={"text": tool_output.text[: self._max_tool_result_characters]}
        )

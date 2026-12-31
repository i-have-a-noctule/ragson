from collections.abc import Mapping
from typing import ClassVar, override

from pydantic import Field, JsonValue

from ragson_sdk.chunks.schemas import AgentToolName
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.language_models.schemas import ToolSpec
from ragson_sdk.strategies.agent_tools.base import AgentTool, AgentToolContext, AgentToolOutput
from ragson_sdk.strategies.agent_tools.knowledge_files import (
    KnowledgeFile,
    KnowledgeFiles,
    passages_read,
)

READ_FILE_TOOL_NAME: AgentToolName = "read_file"


class ReadFileArguments(FrozenModel):
    path: str
    offset: int = Field(default=1, ge=1)
    limit: int | None = Field(default=None, ge=1)


def _read(file: KnowledgeFile, request: ReadFileArguments, max_characters: int) -> AgentToolOutput:
    line_count = len(file.lines)
    if request.offset > line_count:
        return AgentToolOutput(text=f"{file.path} has only {line_count} lines")
    last_wanted = min(line_count, request.offset + (request.limit or line_count) - 1)
    numbered: list[str] = []
    read: list[str] = []
    length = 0
    for line_number in range(request.offset, last_wanted + 1):
        line = file.lines[line_number - 1]
        length += len(line) + len(f"{line_number}\t\n")
        if read and length > max_characters:
            break
        # Only a first line can be longer than the limit; grep still finds the text after the cut.
        shown_line = line[:max_characters]
        read.append(shown_line)
        numbered.append(f"{line_number}\t{shown_line}")
    last_read = request.offset + len(read) - 1
    if len(read[0]) < len(file.lines[request.offset - 1]):
        numbered.append(f"(line {request.offset} is cut at {max_characters} characters)")
    if last_read < line_count:
        numbered.append(
            f"(lines {request.offset}-{last_read} of {line_count}. "
            f"Continue with offset {last_read + 1})"
        )
    return AgentToolOutput(
        text="\n".join(numbered),
        touched_chunks=passages_read(file, "\n".join(read), found_by=READ_FILE_TOOL_NAME),
    )


class ReadFileTool(AgentTool):
    name: ClassVar[AgentToolName] = READ_FILE_TOOL_NAME

    def __init__(self, *, files: KnowledgeFiles) -> None:
        self._files = files

    @override
    def spec(self) -> ToolSpec:
        return ToolSpec(
            name=self.name,
            description=(
                "Read a file with its line numbers, like cat -n. The first lines hold its title, "
                "status, trust tier and whether it is stale. For a long file, pass the line "
                "number that grep gave as the offset."
            ),
            parameters_schema={
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "A path from grep or glob"},
                    "offset": {
                        "type": "integer",
                        "description": "The first line to read",
                        "default": 1,
                        "minimum": 1,
                    },
                    "limit": {
                        "type": "integer",
                        "description": "How many lines to read. Leave it out to read on",
                        "minimum": 1,
                    },
                },
                "required": ["path"],
            },
        )

    @override
    async def run(
        self, arguments: Mapping[str, JsonValue], context: AgentToolContext
    ) -> AgentToolOutput:
        request = ReadFileArguments.model_validate(arguments)
        file = next(
            (file for file in await self._files.visible(context) if file.path == request.path),
            None,
        )
        if file is None:
            return AgentToolOutput(text=f"no such file: {request.path}")
        return _read(file, request, context.max_result_characters)

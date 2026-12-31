from collections.abc import Mapping
from typing import ClassVar, override

from pydantic import Field, JsonValue

from ragson_sdk.chunks.schemas import AgentToolName
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.language_models.schemas import ToolSpec
from ragson_sdk.strategies.agent_tools.base import AgentTool, AgentToolContext, AgentToolOutput
from ragson_sdk.strategies.agent_tools.grep import MAXIMUM_GLOB_CHARACTERS
from ragson_sdk.strategies.agent_tools.knowledge_files import (
    ANY_FOLDERS,
    KnowledgeFiles,
    matches_glob,
)

GLOB_TOOL_NAME: AgentToolName = "glob"
NO_FILES = "no files"


class GlobArguments(FrozenModel):
    pattern: str = Field(default=ANY_FOLDERS, min_length=1, max_length=MAXIMUM_GLOB_CHARACTERS)


class GlobTool(AgentTool):
    name: ClassVar[AgentToolName] = GLOB_TOOL_NAME

    def __init__(self, *, files: KnowledgeFiles) -> None:
        self._files = files

    @override
    def spec(self) -> ToolSpec:
        return ToolSpec(
            name=self.name,
            description=(
                "List the paths of the files that match a glob pattern. A pattern with no slash "
                "matches the file name in any folder."
            ),
            parameters_schema={
                "type": "object",
                "properties": {
                    "pattern": {
                        "type": "string",
                        "description": "e.g. *refund* or policies/**. The default lists every file",
                        "default": ANY_FOLDERS,
                    }
                },
            },
        )

    @override
    async def run(
        self, arguments: Mapping[str, JsonValue], context: AgentToolContext
    ) -> AgentToolOutput:
        pattern = GlobArguments.model_validate(arguments).pattern
        paths = [
            file.path
            for file in await self._files.visible(context)
            if matches_glob(file.path, pattern)
        ]
        if not paths:
            return AgentToolOutput(text=NO_FILES)
        listing = "\n".join(paths)
        if len(listing) <= context.max_result_characters:
            return AgentToolOutput(text=listing)
        shown = listing[: context.max_result_characters].rpartition("\n")[0] or paths[0]
        shown_count = shown.count("\n") + 1
        return AgentToolOutput(
            text=f"{shown}\n(cut: {shown_count} of {len(paths)} files. Use a narrower pattern)"
        )

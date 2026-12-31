from collections.abc import Mapping
from typing import ClassVar, override

from pydantic import Field, JsonValue

from ragson_sdk.chunks.schemas import AgentToolName
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.language_models.schemas import ToolSpec
from ragson_sdk.strategies.agent_tools.base import AgentTool, AgentToolContext, AgentToolOutput
from ragson_sdk.strategies.agent_tools.knowledge_files import (
    ANY_FOLDERS,
    MAXIMUM_GLOB_CHARACTERS,
    KnowledgeFiles,
    matches_glob,
)
from ragson_sdk.strategies.agent_tools.results import count_that_fit

GLOB_TOOL_NAME: AgentToolName = "glob"
NO_FILES = "no files"


class GlobArguments(FrozenModel):
    pattern: str = Field(default=ANY_FOLDERS, max_length=MAXIMUM_GLOB_CHARACTERS)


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
        shown_count = count_that_fit(paths, context.max_result_characters)
        listing = "\n".join(paths[:shown_count])
        if shown_count == len(paths):
            return AgentToolOutput(text=listing)
        return AgentToolOutput(
            text=f"{listing}\n(cut: {shown_count} of {len(paths)} files. Use a narrower pattern)"
        )

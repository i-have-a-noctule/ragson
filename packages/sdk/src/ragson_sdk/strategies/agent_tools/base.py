from abc import ABC, abstractmethod
from collections.abc import Mapping
from typing import ClassVar

from pydantic import JsonValue

from ragson_sdk.chunks.schemas import AgentToolName, ConceptFilter, RetrievedChunk
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.language_models.schemas import ToolSpec
from ragson_sdk.strategies.schemas import DEFAULT_AGENT_MAX_TOOL_RESULT_CHARACTERS

NO_EXTRA_GUIDANCE = ""


class AgentToolContext(FrozenModel):
    knowledge_base_ids: tuple[str, ...]
    concept_filter: ConceptFilter | None = None
    # Each tool bounds its own answer, so a touched chunk holds the text the model read.
    max_result_characters: int = DEFAULT_AGENT_MAX_TOOL_RESULT_CHARACTERS


class AgentToolOutput(FrozenModel):
    text: str
    touched_chunks: tuple[RetrievedChunk, ...] = ()
    # Why the call failed, for the audit; the model reads the same words in `text`.
    error: str | None = None


def failed_output(reason: str) -> AgentToolOutput:
    return AgentToolOutput(text=reason, error=reason)


class AgentTool(ABC):
    name: ClassVar[AgentToolName]
    guidance: ClassVar[str] = NO_EXTRA_GUIDANCE

    @abstractmethod
    def spec(self) -> ToolSpec: ...

    @abstractmethod
    async def run(
        self, arguments: Mapping[str, JsonValue], context: AgentToolContext
    ) -> AgentToolOutput:
        """Raises pydantic.ValidationError when the arguments do not match the spec."""

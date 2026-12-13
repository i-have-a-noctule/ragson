from abc import ABC, abstractmethod
from collections.abc import Mapping
from typing import ClassVar

from pydantic import JsonValue

from ragson_sdk.chunks.schemas import AgentToolName, ConceptFilter, RetrievedChunk
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.language_models.schemas import ToolSpec

NO_EXTRA_GUIDANCE = ""


class AgentToolContext(FrozenModel):
    knowledge_base_ids: tuple[str, ...]
    index_id: str
    concept_filter: ConceptFilter | None = None


class AgentToolOutput(FrozenModel):
    text: str
    touched_chunks: tuple[RetrievedChunk, ...] = ()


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

from typing import override

from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.prompts.base import Prompt
from ragson_sdk.prompts.schemas import PromptName

CHUNK_CONTEXT_INSTRUCTION = """You write a short context that places one chunk inside its \
document, so that a search finds the chunk.
Rules:
- Use the SAME language as the document.
- Name the document, the section and the subject of the chunk. Replace words such as "it" or \
"this" with the name.
- Write one or two sentences. Do not answer, judge or repeat the chunk.
- Respond ONLY with the context."""


class ChunkContextRequest(FrozenModel):
    document: str
    chunk: str


class ChunkContextPrompt(Prompt):
    name = PromptName.INGEST_CHUNK_CONTEXT

    @override
    def _instruction(self, request: FrozenModel) -> str:
        return CHUNK_CONTEXT_INSTRUCTION

    @override
    def _data(self, request: FrozenModel) -> str:
        """The document goes first, so a provider reuses it for every chunk of the document."""
        prompt_request = ChunkContextRequest.model_validate(request)
        return (
            f"<document>\n{prompt_request.document}\n</document>\n\n"
            f"<chunk>\n{prompt_request.chunk}\n</chunk>"
        )

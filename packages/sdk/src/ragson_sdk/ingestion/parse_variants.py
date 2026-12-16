import asyncio
from abc import ABC, abstractmethod
from pathlib import Path
from typing import override

from ragson_sdk.core.progress import ProgressListener
from ragson_sdk.ingestion.errors import DocumentParserMissingError
from ragson_sdk.ingestion.index_options import IndexOptions


class ParseVariants(ABC):
    """The parses of the originals that an index with its own parser reads."""

    @abstractmethod
    def parse_root(self, knowledge_base_id: str, options: IndexOptions) -> Path | None:
        """The folder of the chosen parser; None reads the parse of the knowledge base."""

    @abstractmethod
    async def ensure(
        self,
        knowledge_base_id: str,
        options: IndexOptions,
        *,
        progress: ProgressListener,
        stop_requested: asyncio.Event | None,
    ) -> None:
        """Writes every parse that is missing. A parse that exists is never made again."""


class KnowledgeBaseParseOnly(ParseVariants):
    """Refuses a chosen parser, so an index never reads another parse than the one it names."""

    @override
    def parse_root(self, knowledge_base_id: str, options: IndexOptions) -> Path | None:
        if options.parser is not None:
            raise DocumentParserMissingError(parser=options.parser)
        return None

    @override
    async def ensure(
        self,
        knowledge_base_id: str,
        options: IndexOptions,
        *,
        progress: ProgressListener,
        stop_requested: asyncio.Event | None,
    ) -> None:
        self.parse_root(knowledge_base_id, options)

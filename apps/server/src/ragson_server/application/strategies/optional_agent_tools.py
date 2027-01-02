from collections.abc import Callable, Sequence
from functools import partial
from pathlib import Path

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.knowledge.concept_lookup import ConceptLookup
from ragson_sdk.knowledge.schemas import PARSE_CACHE_DIRECTORY
from ragson_sdk.source_documents.base import SourceDocumentReader
from ragson_sdk.source_documents.readers.converted_markdown import ConvertedMarkdownReader
from ragson_sdk.strategies.agent_tools.base import AgentTool
from ragson_sdk.strategies.agent_tools.query_table import QueryTableTool
from ragson_sdk.strategies.agent_tools.read_document import ReadDocumentTool
from ragson_sdk.strategies.agent_tools.visible_concepts import (
    visible_concepts,
    visible_table_ids,
)
from ragson_sdk.strategies.schemas import JustGrepParameters, RAGQuery
from ragson_sdk.tables.base import TableStore
from ragson_sdk.tables.stores.sqlite import SqliteTableStore
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.application.knowledge_base_drafts.storage import upload_paths
from ragson_server.application.knowledge_bases.tables import knowledge_base_tables_path
from ragson_server.config import Settings


def _tables_database_path(settings: Settings, knowledge_base_id: str) -> Path:
    tables_path = knowledge_base_tables_path(settings, knowledge_base_id)
    if tables_path.is_file():
        return tables_path
    # A knowledge base the boot migration could not rebuild keeps its tables in its uploads.
    return upload_paths(knowledge_base_id, settings).tables_database


def _knowledge_base_root(settings: Settings, knowledge_base_id: str) -> Path:
    return settings.knowledge_bases_directory / knowledge_base_id


def _has_parsed_documents(settings: Settings, knowledge_base_id: str) -> bool:
    return (_knowledge_base_root(settings, knowledge_base_id) / PARSE_CACHE_DIRECTORY).is_dir()


class OptionalAgentTools:
    def __init__(
        self,
        *,
        table_store: TableStore,
        document_reader: SourceDocumentReader,
        has_parsed_documents: Callable[[str], bool],
    ) -> None:
        self._table_store = table_store
        self._document_reader = document_reader
        self._has_parsed_documents = has_parsed_documents

    @property
    def table_store(self) -> TableStore:
        return self._table_store

    async def for_query(
        self,
        query: RAGQuery,
        parameters: JustGrepParameters,
        concept_lookup: ConceptLookup,
    ) -> tuple[AgentTool, ...]:
        tools: list[AgentTool] = []
        queryable_table_ids = (
            await self.queryable_table_ids(query, concept_lookup)
            if parameters.query_table_tool
            else {}
        )
        can_read_documents = parameters.read_document_tool and any(
            self._has_parsed_documents(knowledge_base_id)
            for knowledge_base_id in query.knowledge_base_ids
        )
        if can_read_documents:
            tools.append(
                ReadDocumentTool(
                    document_reader=self._document_reader,
                    concept_lookup=concept_lookup,
                    queryable_table_ids=queryable_table_ids,
                )
            )
        if queryable_table_ids:
            tools.append(
                QueryTableTool(
                    table_store=self._table_store,
                    table_ids=queryable_table_ids,
                    max_rows=parameters.max_query_rows,
                )
            )
        return tuple(tools)

    async def queryable_table_ids(
        self, query: RAGQuery, concept_lookup: ConceptLookup
    ) -> dict[str, tuple[str, ...]]:
        """The stored tables that the filter of the question allows."""
        stored_table_ids = await run_blocking(
            BlockingPool.FILES_AND_CPU, self._stored_table_ids, query.knowledge_base_ids
        )
        if query.concept_filter is None:
            return stored_table_ids
        concepts = await visible_concepts(
            concept_lookup, query.knowledge_base_ids, query.concept_filter
        )
        return visible_table_ids(stored_table_ids, concepts)

    def _stored_table_ids(self, knowledge_base_ids: Sequence[str]) -> dict[str, tuple[str, ...]]:
        stored_table_ids = {
            knowledge_base_id: self._table_store.table_ids(knowledge_base_id)
            for knowledge_base_id in knowledge_base_ids
        }
        return {
            knowledge_base_id: table_ids
            for knowledge_base_id, table_ids in stored_table_ids.items()
            if table_ids
        }


def build_optional_agent_tools(settings: Settings, tracing: TracingRuntime) -> OptionalAgentTools:
    return OptionalAgentTools(
        table_store=SqliteTableStore(
            database_path_of=partial(_tables_database_path, settings), tracing=tracing
        ),
        document_reader=ConvertedMarkdownReader(
            knowledge_base_root_of=partial(_knowledge_base_root, settings), tracing=tracing
        ),
        has_parsed_documents=partial(_has_parsed_documents, settings),
    )

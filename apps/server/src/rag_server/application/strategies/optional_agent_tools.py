from collections.abc import Callable
from functools import partial
from pathlib import Path

from rag_sdk.source_documents.base import SourceDocumentReader
from rag_sdk.source_documents.readers.converted_markdown import ConvertedMarkdownReader
from rag_sdk.strategies.agent_tools.base import AgentTool
from rag_sdk.strategies.agent_tools.query_table import QueryTableTool
from rag_sdk.strategies.agent_tools.read_document import ReadDocumentTool
from rag_sdk.strategies.schemas import AgenticParameters, RAGQuery
from rag_sdk.tables.base import TableStore
from rag_sdk.tables.stores.sqlite import SqliteTableStore
from rag_sdk.tracing.base import TracingRuntime
from rag_sdk.vector_stores.naming import CollectionNamer
from rag_server.application.knowledge_base_drafts.storage import upload_paths
from rag_server.application.strategies.schemas import StrategyComponents
from rag_server.config import Settings


def _tables_database_path(settings: Settings, knowledge_base_id: str) -> Path:
    return upload_paths(knowledge_base_id, settings).tables_database


def _converted_directory(settings: Settings, knowledge_base_id: str) -> Path:
    return upload_paths(knowledge_base_id, settings).converted


def _has_converted_documents(settings: Settings, knowledge_base_id: str) -> bool:
    return _converted_directory(settings, knowledge_base_id).is_dir()


class OptionalAgentTools:
    def __init__(
        self,
        *,
        table_store: TableStore,
        document_reader: SourceDocumentReader,
        has_converted_documents: Callable[[str], bool],
    ) -> None:
        self._table_store = table_store
        self._document_reader = document_reader
        self._has_converted_documents = has_converted_documents

    def for_query(
        self, query: RAGQuery, components: StrategyComponents, parameters: AgenticParameters
    ) -> tuple[AgentTool, ...]:
        tools: list[AgentTool] = []
        queryable_table_ids = self._stored_table_ids(query) if parameters.query_table_tool else {}
        can_read_documents = parameters.read_document_tool and self._has_breadcrumb_index(
            query, components
        )
        if can_read_documents:
            tools.append(
                ReadDocumentTool(
                    document_reader=self._document_reader,
                    max_characters=parameters.max_tool_result_characters,
                    queryable_table_ids=queryable_table_ids,
                )
            )
        if queryable_table_ids:
            tools.append(
                QueryTableTool(table_store=self._table_store, max_rows=parameters.max_query_rows)
            )
        return tuple(tools)

    def _stored_table_ids(self, query: RAGQuery) -> dict[str, tuple[str, ...]]:
        stored_table_ids = {
            knowledge_base_id: self._table_store.table_ids(knowledge_base_id)
            for knowledge_base_id in query.knowledge_base_ids
        }
        return {
            knowledge_base_id: table_ids
            for knowledge_base_id, table_ids in stored_table_ids.items()
            if table_ids
        }

    def _has_breadcrumb_index(self, query: RAGQuery, components: StrategyComponents) -> bool:
        collection_namer = CollectionNamer(
            embedding_model_name=components.embedding_model.model_name
        )
        readable_knowledge_base_ids = [
            knowledge_base_id
            for knowledge_base_id in query.knowledge_base_ids
            if self._has_converted_documents(knowledge_base_id)
        ]
        for knowledge_base_id in readable_knowledge_base_ids:
            collection = components.vector_store.describe_collection(
                collection_namer.collection_for(knowledge_base_id, query.index_id)
            )
            manifest = collection.manifest if collection is not None else None
            if manifest is not None and manifest.chunking.include_breadcrumb:
                return True
        return False


def build_optional_agent_tools(settings: Settings, tracing: TracingRuntime) -> OptionalAgentTools:
    return OptionalAgentTools(
        table_store=SqliteTableStore(
            database_path_of=partial(_tables_database_path, settings), tracing=tracing
        ),
        document_reader=ConvertedMarkdownReader(
            converted_directory_of=partial(_converted_directory, settings), tracing=tracing
        ),
        has_converted_documents=partial(_has_converted_documents, settings),
    )

from collections.abc import Callable
from functools import partial
from pathlib import Path

from rag_sdk.knowledge.schemas import PARSE_CACHE_DIRECTORY
from rag_sdk.source_documents.base import SourceDocumentReader
from rag_sdk.source_documents.readers.converted_markdown import ConvertedMarkdownReader
from rag_sdk.strategies.agent_tools.base import AgentTool
from rag_sdk.strategies.agent_tools.query_table import QueryTableTool
from rag_sdk.strategies.agent_tools.read_document import ReadDocumentTool
from rag_sdk.strategies.schemas import AgenticParameters, RAGQuery
from rag_sdk.tables.base import TableStore
from rag_sdk.tables.schemas import TabularStrategy
from rag_sdk.tables.stores.sqlite import SqliteTableStore
from rag_sdk.tracing.base import TracingRuntime
from rag_sdk.vector_stores.naming import CollectionNamer
from rag_sdk.vector_stores.schemas import CollectionManifest
from rag_server.application.knowledge_base_drafts.storage import upload_paths
from rag_server.application.knowledge_bases.tables import knowledge_base_tables_path
from rag_server.application.strategies.schemas import StrategyComponents
from rag_server.config import Settings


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

    def for_query(
        self, query: RAGQuery, components: StrategyComponents, parameters: AgenticParameters
    ) -> tuple[AgentTool, ...]:
        manifests = self._index_manifests(query, components)
        tools: list[AgentTool] = []
        queryable_table_ids = (
            self._stored_table_ids(manifests) if parameters.query_table_tool else {}
        )
        can_read_documents = parameters.read_document_tool and self._has_breadcrumb_index(manifests)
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

    def _index_manifests(
        self, query: RAGQuery, components: StrategyComponents
    ) -> dict[str, CollectionManifest]:
        collection_namer = CollectionNamer(
            embedding_model_name=components.embedding_model.model_name
        )
        manifests: dict[str, CollectionManifest] = {}
        for knowledge_base_id in query.knowledge_base_ids:
            collection = components.vector_store.describe_collection(
                collection_namer.collection_for(knowledge_base_id, query.index_id)
            )
            if collection is not None and collection.manifest is not None:
                manifests[knowledge_base_id] = collection.manifest
        return manifests

    def _stored_table_ids(
        self, manifests: dict[str, CollectionManifest]
    ) -> dict[str, tuple[str, ...]]:
        stored_table_ids = {
            knowledge_base_id: self._table_store.table_ids(knowledge_base_id)
            for knowledge_base_id, manifest in manifests.items()
            if manifest.chunking.tabular_strategy is TabularStrategy.TABLE_PROFILES
        }
        return {
            knowledge_base_id: table_ids
            for knowledge_base_id, table_ids in stored_table_ids.items()
            if table_ids
        }

    def _has_breadcrumb_index(self, manifests: dict[str, CollectionManifest]) -> bool:
        return any(
            manifest.chunking.include_breadcrumb and self._has_parsed_documents(knowledge_base_id)
            for knowledge_base_id, manifest in manifests.items()
        )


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

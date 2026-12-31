from collections.abc import Mapping, Sequence
from itertools import chain
from typing import ClassVar, override

from pydantic import JsonValue

from ragson_sdk.chunks.building import text_content_hash
from ragson_sdk.chunks.schemas import AgentToolName, RetrievedChunk
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.latency import measure_latency
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.language_models.schemas import ToolSpec
from ragson_sdk.strategies.agent_tools.base import AgentTool, AgentToolContext, AgentToolOutput
from ragson_sdk.strategies.agent_tools.results import cut_text, markdown_rows, synthetic_chunk
from ragson_sdk.tables.base import TableStore
from ragson_sdk.tables.errors import TableError
from ragson_sdk.tables.profile_text import TABLES_FOLDER
from ragson_sdk.tables.schemas import TableQueryRequest, table_resource

QUERY_TABLE_TOOL_NAME: AgentToolName = "query_table"
QUERY_CHUNK_ID_SEPARATOR = "::query:"
QUERY_DIGEST_CHARACTERS = 12
# The list enters every turn, so a knowledge base with many sheets cannot grow it without bound.
MAXIMUM_LISTED_TABLES = 50


class QueryTableArguments(FrozenModel):
    table_id: str
    sql: str


def _query_chunk(knowledge_base_id: str, table_id: str, sql: str, rows_text: str) -> RetrievedChunk:
    query_digest = text_content_hash(sql)[:QUERY_DIGEST_CHARACTERS]
    return synthetic_chunk(
        chunk_id=(
            f"{table_resource(knowledge_base_id, table_id)}{QUERY_CHUNK_ID_SEPARATOR}{query_digest}"
        ),
        knowledge_base_id=knowledge_base_id,
        concept_path=f"{TABLES_FOLDER}/{table_id}.md",
        text=f"{sql}\n\n{rows_text}",
        found_by=QUERY_TABLE_TOOL_NAME,
    )


class QueryTableTool(AgentTool):
    name: ClassVar[AgentToolName] = QUERY_TABLE_TOOL_NAME
    guidance: ClassVar[str] = (
        "query_table: run one read-only SQLite SELECT on a table that this tool lists. "
        "Use the table id as the table name, and put a name in double quotes when it is an "
        "SQL keyword. Use it for counts, sums, filters and exact values. Example: "
        'SELECT region, SUM(amount) FROM sales_2024 WHERE "year" = 2024 GROUP BY region. '
        "If the query returns an SQL error, read the error and fix the query once."
    )

    def __init__(
        self, *, table_store: TableStore, table_ids: Mapping[str, tuple[str, ...]], max_rows: int
    ) -> None:
        self._table_store = table_store
        self._table_ids = tuple(chain.from_iterable(table_ids.values()))
        self._max_rows = max_rows

    @override
    def spec(self) -> ToolSpec:
        return ToolSpec(
            name=self.name,
            description=f"{self.guidance} {self._table_list()}",
            parameters_schema={
                "type": "object",
                "properties": {
                    "table_id": {
                        "type": "string",
                        "description": "One of the listed table ids",
                    },
                    "sql": {"type": "string", "description": "One SQLite SELECT statement"},
                },
                "required": ["table_id", "sql"],
            },
        )

    def _table_list(self) -> str:
        listed = ", ".join(self._table_ids[:MAXIMUM_LISTED_TABLES])
        hidden_count = len(self._table_ids) - MAXIMUM_LISTED_TABLES
        more = f", and {hidden_count} more" if hidden_count > 0 else ""
        return f"Tables: {listed}{more}."

    @override
    async def run(
        self, arguments: Mapping[str, JsonValue], context: AgentToolContext
    ) -> AgentToolOutput:
        query_arguments = QueryTableArguments.model_validate(arguments)
        table_id = query_arguments.table_id.strip().lower()
        knowledge_base_id = await run_blocking(
            BlockingPool.FILES_AND_CPU,
            self._knowledge_base_holding,
            table_id,
            context.knowledge_base_ids,
        )
        if knowledge_base_id is None:
            return AgentToolOutput(text=f"table not found: {table_id}")
        try:
            with measure_latency("tool_read"):
                query_result = await run_blocking(
                    BlockingPool.FILES_AND_CPU,
                    self._table_store.query,
                    TableQueryRequest(
                        knowledge_base_id=knowledge_base_id,
                        table_id=table_id,
                        sql=query_arguments.sql,
                        max_rows=self._max_rows,
                    ),
                )
        except TableError as error:
            return AgentToolOutput(text=str(error))
        rows_text = cut_text(markdown_rows(query_result), context.max_result_characters)
        return AgentToolOutput(
            text=rows_text,
            touched_chunks=(
                _query_chunk(knowledge_base_id, table_id, query_arguments.sql, rows_text),
            ),
        )

    def _knowledge_base_holding(
        self, table_id: str, knowledge_base_ids: Sequence[str]
    ) -> str | None:
        return next(
            (
                knowledge_base_id
                for knowledge_base_id in knowledge_base_ids
                if table_id in self._table_store.table_ids(knowledge_base_id)
            ),
            None,
        )

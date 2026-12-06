import pytest

from rag_sdk.language_models.schemas import ToolCall
from rag_sdk.source_documents.readers.converted_markdown import ConvertedMarkdownReader
from rag_sdk.strategies.agent_tools.base import AgentToolContext
from rag_sdk.strategies.agent_tools.query_table import QueryTableTool
from rag_sdk.strategies.agent_tools.read_document import TABULAR_DOCUMENT_ANSWER, ReadDocumentTool
from rag_sdk.strategies.agentic_toolbox import AgenticToolbox
from rag_sdk.strategies.rag_strategies.agentic_prompts import (
    NAVIGATION_INSTRUCTION,
    AgentNavigationPrompt,
    ConversationRequest,
)
from rag_sdk.tables.profiling import typed_table
from rag_sdk.tables.stores.sqlite import SqliteTableStore
from rag_sdk.tables.writing import write_tables

CONTEXT = AgentToolContext(knowledge_base_ids=("sales",), index_id="default")


def test_toolbox_reports_unknown_tools_and_bad_arguments():
    toolbox = AgenticToolbox(tools=(), context=CONTEXT, max_tool_result_characters=100)
    assert toolbox.execute(ToolCall(call_id="1", name="drop_tables", arguments={})) == (
        "unknown tool: drop_tables"
    )
    assert toolbox.tool_specs() == ()


def test_navigation_prompt_text_is_unchanged_without_extra_tools():
    prompt = AgentNavigationPrompt()
    request = ConversationRequest(question="What grew?", messages=())
    assert prompt.generate(request).endswith(f"\n\n{NAVIGATION_INSTRUCTION}\n\nWhat grew?")


def test_navigation_prompt_lists_extra_tool_guidance():
    prompt = AgentNavigationPrompt()
    request = ConversationRequest(
        question="What grew?", messages=(), tool_guidance=("query_table: run one SELECT.",)
    )
    assert "More tools:\n- query_table: run one SELECT.\n\nWhat grew?" in prompt.generate(request)


@pytest.fixture
def table_toolbox(tmp_path):
    table = typed_table(
        table_id="travel_expenses",
        source_file="travel-expenses.csv",
        sheet=None,
        header=("Category", "Amount USD", "Status"),
        rows=(
            ("Hotel", "412.10", "Approved"),
            ("Hotel", "100.00", "Rejected"),
            ("Taxi", "12.40", "Approved"),
            ("Hotel", "87.90", "Approved"),
        ),
    )
    write_tables(tmp_path / "sales.sqlite3", [table])
    store = SqliteTableStore(
        database_path_of=lambda knowledge_base_id: tmp_path / f"{knowledge_base_id}.sqlite3"
    )
    return AgenticToolbox(
        tools=(QueryTableTool(table_store=store, max_rows=2),),
        context=CONTEXT,
        max_tool_result_characters=1000,
    )


def _query_call(sql, table_id="travel_expenses"):
    return ToolCall(call_id="q", name="query_table", arguments={"table_id": table_id, "sql": sql})


def test_query_table_returns_exact_totals_and_records_each_query(table_toolbox):
    total = table_toolbox.execute(
        _query_call(
            "SELECT SUM(amount_usd) AS total FROM travel_expenses "
            "WHERE category = 'Hotel' AND status = 'Approved'"
        )
    )
    rows = table_toolbox.execute(_query_call("SELECT category FROM travel_expenses"))
    assert total == "| total |\n| --- |\n| 500.0 |"
    assert rows.endswith("(only the first 2 rows are shown)")
    assert [chunk.signals.found_by for chunk in table_toolbox.touched_chunks] == [
        "query_table",
        "query_table",
    ]


def test_query_table_turns_refusals_into_text(table_toolbox):
    assert table_toolbox.execute(_query_call("DELETE FROM travel_expenses")).startswith(
        "the query was refused"
    )
    assert table_toolbox.execute(_query_call("SELECT 1", table_id="other")) == (
        "table not found: other"
    )
    assert table_toolbox.touched_chunks == ()


def test_read_document_reads_prose_and_points_tables_to_sql(tmp_path):
    converted = tmp_path / "sales" / "converted"
    converted.mkdir(parents=True)
    (converted / "q3-sales-review.pptx.md").write_text("# Q3 sales review\n\nEMEA grew.")
    reader = ConvertedMarkdownReader(
        converted_directory_of=lambda knowledge_base_id: tmp_path / knowledge_base_id / "converted"
    )
    toolbox = AgenticToolbox(
        tools=(ReadDocumentTool(document_reader=reader, max_characters=10),),
        context=CONTEXT,
        max_tool_result_characters=1000,
    )

    def read(file_name):
        return toolbox.execute(
            ToolCall(call_id="r", name="read_document", arguments={"file_name": file_name})
        )

    assert read("q3-sales-review.pptx") == "# Q3 sales\n\n(cut at 10 characters)"
    assert read("travel.csv") == TABULAR_DOCUMENT_ANSWER
    assert read("../upload.json") == "document not found: ../upload.json"
    assert [chunk.concept_path for chunk in toolbox.touched_chunks] == ["q3-sales-review.pptx"]


def test_query_table_accepts_any_case_and_returns_binary_cells_as_hex(table_toolbox):
    assert (
        table_toolbox.execute(_query_call("SELECT x'ff' AS raw", table_id="Travel_Expenses"))
        == "| raw |\n| --- |\n| ff |"
    )


def test_query_table_reports_sql_errors_and_oversized_values(table_toolbox):
    assert table_toolbox.execute(_query_call("SELECT ?")).startswith("the query failed")
    assert table_toolbox.execute(_query_call("SELECT length(randomblob(500000000))")).startswith(
        "the query failed"
    )

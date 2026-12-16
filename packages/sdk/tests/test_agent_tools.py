import json
import os

import pytest
from pydantic import ValidationError

from ragson_sdk.chunks.schemas import ConceptFilter, KnowledgeBaseVocabulary
from ragson_sdk.knowledge.concept_lookup import ConceptLookup
from ragson_sdk.knowledge.okf_loader import OKFKnowledgeBaseLoader
from ragson_sdk.language_models.schemas import ToolCall
from ragson_sdk.source_documents.readers.converted_markdown import ConvertedMarkdownReader
from ragson_sdk.strategies.agent_tools.base import AgentToolContext
from ragson_sdk.strategies.agent_tools.query_table import QueryTableTool
from ragson_sdk.strategies.agent_tools.read_concept import ReadConceptTool
from ragson_sdk.strategies.agent_tools.read_document import (
    ReadDocumentTool,
    several_documents_named,
    stored_table_answer,
)
from ragson_sdk.strategies.agent_tools.search_filters import (
    MAXIMUM_SCHEMA_VALUES,
    SearchFilterArguments,
    search_filters_schema,
)
from ragson_sdk.strategies.agentic_toolbox import AgenticToolbox
from ragson_sdk.strategies.rag_strategies.agentic_prompts import (
    AgentNavigationPrompt,
    NavigationRequest,
)
from ragson_sdk.tables.extraction import asset_table_identifier
from ragson_sdk.tables.profiling import typed_table
from ragson_sdk.tables.stores.sqlite import SqliteTableStore
from ragson_sdk.tables.writing import write_tables
from ragson_sdk.testing.knowledge import write_asset

CONTEXT = AgentToolContext(knowledge_base_ids=("sales",), index_id="default")


async def test_toolbox_reports_unknown_tools_and_bad_arguments():
    toolbox = AgenticToolbox(tools=(), context=CONTEXT)
    assert (
        await toolbox.execute(ToolCall(call_id="1", name="drop_tables", arguments={}))
    ).text == ("unknown tool: drop_tables")
    assert toolbox.tool_specs() == ()


def test_navigation_prompt_keeps_the_question_out_of_the_system_message():
    prompt = AgentNavigationPrompt()
    request = NavigationRequest(question="What grew?", max_tool_turns=6)
    system, user = prompt.messages(request)
    assert system.role == "system"
    assert system.content == prompt.instruction(request)
    assert "What grew?" not in system.content
    assert user.content is not None
    assert user.content.endswith("Question: What grew?\n\nTool turns: at most 6.")


def test_navigation_prompt_lists_extra_tool_guidance_in_the_instruction():
    prompt = AgentNavigationPrompt()
    request = NavigationRequest(
        question="What grew?", max_tool_turns=6, tool_guidance=("query_table: run one SELECT.",)
    )
    assert prompt.instruction(request).endswith("More tools:\n- query_table: run one SELECT.")


@pytest.fixture
def table_tool(tmp_path) -> QueryTableTool:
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
    lookup = ConceptLookup(loader=OKFKnowledgeBaseLoader(), knowledge_bases_directory=tmp_path)
    return QueryTableTool(table_store=store, concept_lookup=lookup, max_rows=2)


@pytest.fixture
def table_toolbox(table_tool):
    return AgenticToolbox(tools=(table_tool,), context=CONTEXT)


def _query_call(sql, table_id="travel_expenses"):
    return ToolCall(call_id="q", name="query_table", arguments={"table_id": table_id, "sql": sql})


async def test_query_table_returns_exact_totals_and_records_each_query(table_toolbox):
    total = (
        await table_toolbox.execute(
            _query_call(
                "SELECT SUM(amount_usd) AS total FROM travel_expenses "
                "WHERE category = 'Hotel' AND status = 'Approved'"
            )
        )
    ).text
    rows = (await table_toolbox.execute(_query_call("SELECT category FROM travel_expenses"))).text
    assert total == "| total |\n| --- |\n| 500.0 |"
    assert rows.endswith("(only the first 2 rows are shown)")
    assert [chunk.signals.found_by for chunk in table_toolbox.touched_chunks] == [
        "query_table",
        "query_table",
    ]


async def test_query_table_turns_refusals_into_text(table_toolbox):
    assert (
        await table_toolbox.execute(_query_call("DELETE FROM travel_expenses"))
    ).text.startswith("the query was refused")
    assert (await table_toolbox.execute(_query_call("SELECT 1", table_id="other"))).text == (
        "table not found: other"
    )
    assert table_toolbox.touched_chunks == ()


@pytest.fixture
def document_reader(tmp_path):
    sales = tmp_path / "sales"
    write_asset(sales, "q3-sales-review.pptx", parse="# Q3 sales review\n\nEMEA grew.")
    write_asset(sales, "travel.csv", parse="| trip | usd |")
    write_asset(sales, "Sales 2026.xlsx", parse="## Q3 Orders")
    write_asset(sales, "header-only.csv", parse="| region |")
    write_asset(sales, "2023/report.pdf", parse="Sales fell.")
    write_asset(sales, "2024/report.pdf", parse="Sales grew.")
    return ConvertedMarkdownReader(
        knowledge_base_root_of=lambda knowledge_base_id: tmp_path / knowledge_base_id
    ), ConceptLookup(loader=OKFKnowledgeBaseLoader(), knowledge_bases_directory=tmp_path)


def _document_reading(document_reader, queryable_table_ids):
    reader, concept_lookup = document_reader
    toolbox = AgenticToolbox(
        tools=(
            ReadDocumentTool(
                document_reader=reader,
                concept_lookup=concept_lookup,
                queryable_table_ids=queryable_table_ids,
            ),
        ),
        context=CONTEXT.model_copy(update={"max_result_characters": 14}),
    )

    async def read(file_name):
        return (
            await toolbox.execute(
                ToolCall(call_id="r", name="read_document", arguments={"file_name": file_name})
            )
        ).text

    return toolbox, read


async def test_read_document_returns_the_text_when_tables_cannot_be_queried(document_reader):
    toolbox, read = _document_reading(document_reader, {})
    assert await read("q3-sales-review.pptx") == "# Q3 sales rev\n\n(cut at 14 characters)"
    assert await read("travel.csv") == "| trip | usd |"
    assert await read("../upload.json") == "document not found: ../upload.json"
    assert [chunk.concept_path for chunk in toolbox.touched_chunks] == [
        "q3-sales-review.pptx",
        "travel.csv",
    ]


async def test_read_document_names_the_stored_tables_of_a_queryable_file(document_reader):
    travel_id = asset_table_identifier("travel.csv")
    sales_id = asset_table_identifier("Sales 2026.xlsx")
    stored_tables = {
        "sales": (travel_id, f"{travel_id}_2", f"{sales_id}__q3_orders", f"{sales_id}__regions")
    }
    toolbox, read = _document_reading(document_reader, stored_tables)
    assert await read("travel.csv") == stored_table_answer((travel_id, f"{travel_id}_2"))
    assert await read("Sales 2026.xlsx") == stored_table_answer(
        (f"{sales_id}__q3_orders", f"{sales_id}__regions")
    )
    assert await read("header-only.csv") == "| region |"
    assert toolbox.touched_chunks[-1].concept_path == "header-only.csv"


async def test_read_document_refuses_a_name_two_documents_share_and_reads_a_full_path(
    document_reader,
):
    toolbox, read = _document_reading(document_reader, {})
    assert await read("report.pdf") == several_documents_named(
        "report.pdf", ("2023/report.pdf", "2024/report.pdf")
    )
    assert await read("2024/report.pdf") == "Sales grew."
    assert [chunk.concept_path for chunk in toolbox.touched_chunks] == ["2024/report.pdf"]


async def test_query_table_accepts_any_case_and_returns_binary_cells_as_hex(table_toolbox):
    assert (
        await table_toolbox.execute(_query_call("SELECT x'ff' AS raw", table_id="Travel_Expenses"))
    ).text == "| raw |\n| --- |\n| ff |"


async def test_query_table_reports_sql_errors_and_oversized_values(table_toolbox):
    assert (await table_toolbox.execute(_query_call("SELECT ?"))).text.startswith(
        "the query failed"
    )
    assert (
        await table_toolbox.execute(_query_call("SELECT length(randomblob(500000000))"))
    ).text.startswith("the query failed")


def _write_concept(root, concept_path, front_matter, body):
    concept_file = root / concept_path
    concept_file.parent.mkdir(parents=True, exist_ok=True)
    concept_file.write_text(f"---\n{front_matter}\n---\n{body}\n")


async def test_read_concept_shows_trust_and_staleness_and_touches_only_the_text_it_returned(
    tmp_path,
):
    _write_concept(
        tmp_path / "sales",
        "policies/refund.md",
        "title: Refunds\nstatus: deprecated\nstale_after: 2020-01-01",
        "Refunds take ten days. " * 20,
    )
    lookup = ConceptLookup(loader=OKFKnowledgeBaseLoader(), knowledge_bases_directory=tmp_path)
    toolbox = AgenticToolbox(
        tools=(ReadConceptTool(concept_lookup=lookup),),
        context=CONTEXT.model_copy(update={"max_result_characters": 200}),
    )

    output = await toolbox.execute(
        ToolCall(call_id="1", name="read_concept", arguments={"concept_path": "policies/refund.md"})
    )

    header, body = output.text.split("\n", 1)
    assert json.loads(header) == {
        "path": "policies/refund.md",
        "title": "Refunds",
        "trust": "unverified",
        "status": "deprecated",
        "stale": True,
    }
    assert body.endswith(f"(cut at {200 - len(header) - 1} characters)")
    touched_text = toolbox.touched_chunks[0].text
    assert body.startswith(touched_text)
    assert len(touched_text) == 200 - len(header) - 1


async def test_the_concept_lookup_reads_a_knowledge_base_again_after_a_file_changes(tmp_path):
    root = tmp_path / "sales"
    _write_concept(root, "policies/refund.md", "title: Refunds", "Ten days.")
    lookup = ConceptLookup(loader=OKFKnowledgeBaseLoader(), knowledge_bases_directory=tmp_path)
    first = await lookup.find(("sales",), "policies/refund.md")

    _write_concept(root, "policies/refund.md", "title: Refunds", "Five days.")
    concept_file = root / "policies/refund.md"
    later = concept_file.stat().st_mtime + 10
    os.utime(concept_file, (later, later))
    second = await lookup.find(("sales",), "policies/refund.md")

    assert first is not None
    assert second is not None
    assert first.concept.body == "Ten days."
    assert second.concept.body == "Five days."


def test_the_filter_schema_names_at_most_the_maximum_values_and_so_does_the_error():
    many_tags = tuple(f"tag{number:03d}" for number in range(MAXIMUM_SCHEMA_VALUES + 10))
    vocabulary = KnowledgeBaseVocabulary(tags=many_tags, statuses=("active",))

    schema = search_filters_schema(vocabulary)
    properties = schema["properties"]
    assert isinstance(properties, dict)
    tag_schema = properties["tags"]
    status_schema = properties["statuses"]
    assert isinstance(tag_schema, dict)
    assert isinstance(status_schema, dict)
    assert tag_schema["items"] == {"type": "string"}
    assert str(tag_schema["description"]).endswith(
        f"{many_tags[MAXIMUM_SCHEMA_VALUES - 1]} and 10 more."
    )
    assert status_schema["items"] == {"type": "string", "enum": ["active"]}
    with pytest.raises(ValidationError) as refusal:
        SearchFilterArguments.model_validate({"tags": ["sales"]}, context=vocabulary)
    assert f"{many_tags[MAXIMUM_SCHEMA_VALUES - 1]} and 10 more" in str(refusal.value)
    assert many_tags[MAXIMUM_SCHEMA_VALUES] not in str(refusal.value)


async def test_a_read_tool_refuses_a_concept_outside_the_scope_and_the_run_goes_on(tmp_path):
    _write_concept(tmp_path / "sales", "policies/refund.md", "title: Refunds", "Ten days.")
    _write_concept(tmp_path / "sales", "handbook/travel.md", "title: Travel", "Book early.")
    lookup = ConceptLookup(loader=OKFKnowledgeBaseLoader(), knowledge_bases_directory=tmp_path)
    toolbox = AgenticToolbox(
        tools=(ReadConceptTool(concept_lookup=lookup),),
        context=CONTEXT.model_copy(
            update={"concept_filter": ConceptFilter(root_folders=("policies",))}
        ),
    )

    outside = await toolbox.execute(
        ToolCall(call_id="1", name="read_concept", arguments={"concept_path": "handbook/travel.md"})
    )
    inside = await toolbox.execute(
        ToolCall(call_id="2", name="read_concept", arguments={"concept_path": "policies/refund.md"})
    )

    assert "outside the scope of this run" in outside.text
    assert "Ten days." in inside.text
    assert [chunk.concept_path for chunk in toolbox.touched_chunks] == ["policies/refund.md"]


async def test_query_table_refuses_a_table_no_concept_in_scope_was_written_from(table_tool):
    scoped = AgenticToolbox(
        tools=(table_tool,),
        context=CONTEXT.model_copy(
            update={"concept_filter": ConceptFilter(root_folders=("policies",))}
        ),
    )

    output = await scoped.execute(_query_call("SELECT category FROM travel_expenses"))

    assert "outside the scope of this run" in output.text

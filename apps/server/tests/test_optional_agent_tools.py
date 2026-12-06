from rag_sdk.chunking.schemas import RecursiveChunking
from rag_sdk.ingestion.schemas import IngestionRequest
from rag_sdk.strategies.agent_tools.base import AgentToolContext
from rag_sdk.strategies.agent_tools.read_document import ReadDocumentTool, stored_table_answer
from rag_sdk.strategies.schemas import AgenticParameters, RAGQuery, StrategyParameterSet
from rag_sdk.tables.profiling import typed_table
from rag_sdk.tables.writing import write_tables
from rag_server.application.knowledge_base_drafts.storage import upload_paths
from rag_server.application.strategies.optional_agent_tools import build_optional_agent_tools
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, TestHarness, build_harness, write_demo_bundle

BREADCRUMB_INDEX_ID = "recursive-1000-200-breadcrumb"


def _offered_tool_names(
    harness: TestHarness, *, index_id: str = "default", parameters: AgenticParameters | None = None
) -> set[str]:
    query = RAGQuery(
        query="What is hybrid search?",
        strategy="agentic",
        knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,),
        index_id=index_id,
        parameters=StrategyParameterSet(agentic=parameters or AgenticParameters()),
    )
    harness.strategy_factory.build(query, harness.components).execute(query)
    return {spec.name for spec in harness.language_model.requests[-1].tools}


def _demo_harness(tmp_path) -> TestHarness:
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    harness.pipeline().ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID))
    return harness


def _store_a_table(harness: TestHarness) -> None:
    table = typed_table(
        table_id="travel",
        source_file="travel.csv",
        sheet=None,
        header=("Category", "Amount"),
        rows=(("Hotel", "10"),),
    )
    write_tables(upload_paths(DEMO_KNOWLEDGE_BASE_ID, harness.settings).tables_database, [table])


def test_the_agent_keeps_its_three_tools_without_tables_or_breadcrumbs(tmp_path):
    harness = _demo_harness(tmp_path)
    assert _offered_tool_names(harness) == {"search", "read_concept", "follow_links"}


def test_stored_tables_add_query_table_unless_its_toggle_is_off(tmp_path):
    harness = _demo_harness(tmp_path)
    _store_a_table(harness)
    assert "query_table" in _offered_tool_names(harness)
    assert "query_table" not in _offered_tool_names(
        harness, parameters=AgenticParameters(query_table_tool=False)
    )


def test_a_breadcrumb_index_adds_read_document_unless_its_toggle_is_off(tmp_path):
    harness = _demo_harness(tmp_path)
    harness.pipeline().ingest(
        IngestionRequest(
            knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID,
            index_id=BREADCRUMB_INDEX_ID,
            chunking=RecursiveChunking(include_breadcrumb=True),
        )
    )
    assert "read_document" not in _offered_tool_names(harness, index_id=BREADCRUMB_INDEX_ID)
    upload_paths(DEMO_KNOWLEDGE_BASE_ID, harness.settings).converted.mkdir(parents=True)
    assert "read_document" not in _offered_tool_names(harness)
    assert "read_document" in _offered_tool_names(harness, index_id=BREADCRUMB_INDEX_ID)
    assert "read_document" not in _offered_tool_names(
        harness,
        index_id=BREADCRUMB_INDEX_ID,
        parameters=AgenticParameters(read_document_tool=False),
    )


def _read_travel_file(harness: TestHarness, parameters: AgenticParameters) -> str:
    query = RAGQuery(
        query="What did travel cost?",
        strategy="agentic",
        knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,),
        index_id=BREADCRUMB_INDEX_ID,
        parameters=StrategyParameterSet(agentic=parameters),
    )
    tools = build_optional_agent_tools(harness.settings, harness.tracing).for_query(
        query, harness.components, parameters
    )
    read_document = next(tool for tool in tools if isinstance(tool, ReadDocumentTool))
    context = AgentToolContext(
        knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,), index_id=BREADCRUMB_INDEX_ID
    )
    return read_document.run({"file_name": "travel.csv"}, context).text


def test_read_document_names_a_stored_table_only_while_query_table_is_offered(tmp_path):
    harness = _demo_harness(tmp_path)
    harness.pipeline().ingest(
        IngestionRequest(
            knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID,
            index_id=BREADCRUMB_INDEX_ID,
            chunking=RecursiveChunking(include_breadcrumb=True),
        )
    )
    converted = upload_paths(DEMO_KNOWLEDGE_BASE_ID, harness.settings).converted
    converted.mkdir(parents=True)
    (converted / "travel.csv.md").write_text("| Category | Amount |")
    _store_a_table(harness)
    assert _read_travel_file(harness, AgenticParameters()) == stored_table_answer(("travel",))
    assert _read_travel_file(harness, AgenticParameters(query_table_tool=False)) == (
        "| Category | Amount |"
    )

from ragson_sdk.chunking.schemas import RecursiveChunking
from ragson_sdk.ingestion.schemas import IngestionRequest
from ragson_sdk.knowledge.concept_lookup import ConceptLookup
from ragson_sdk.strategies.agent_tools.base import AgentToolContext
from ragson_sdk.strategies.agent_tools.read_document import ReadDocumentTool, stored_table_answer
from ragson_sdk.strategies.schemas import AgenticParameters, RAGQuery, StrategyParameterSet
from ragson_sdk.tables.extraction import asset_table_identifier
from ragson_sdk.tables.profiling import typed_table
from ragson_sdk.tables.schemas import TabularStrategy
from ragson_sdk.tables.writing import write_tables
from ragson_sdk.testing.knowledge import write_asset
from ragson_server.application.knowledge_bases.tables import knowledge_base_tables_path
from ragson_server.application.strategies.optional_agent_tools import build_optional_agent_tools
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, TestHarness, build_harness, write_demo_bundle

TRAVEL_TABLE_ID = asset_table_identifier("travel.csv")
BREADCRUMB_INDEX_ID = "recursive-1000-200-breadcrumb"


async def _offered_tool_names(
    harness: TestHarness, *, index_id: str = "default", parameters: AgenticParameters | None = None
) -> set[str]:
    query = RAGQuery(
        query="What is hybrid search?",
        strategy="agentic",
        knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,),
        index_id=index_id,
        parameters=StrategyParameterSet(agentic=parameters or AgenticParameters()),
    )
    await (await harness.strategy_factory.build(query, harness.components)).execute(query)
    return {spec.name for spec in harness.language_model.requests[-1].tools}


async def _demo_harness(tmp_path) -> TestHarness:
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    await harness.pipeline().ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID))
    return harness


def _store_a_table(harness: TestHarness) -> None:
    table = typed_table(
        table_id=TRAVEL_TABLE_ID,
        source_file="travel.csv",
        sheet=None,
        header=("Category", "Amount"),
        rows=(("Hotel", "10"),),
    )
    write_tables(knowledge_base_tables_path(harness.settings, DEMO_KNOWLEDGE_BASE_ID), [table])


def _write_travel_asset(harness: TestHarness) -> None:
    write_asset(
        harness.settings.knowledge_bases_directory / DEMO_KNOWLEDGE_BASE_ID,
        "travel.csv",
        parse="| Category | Amount |",
    )


async def test_the_agent_keeps_its_three_tools_without_tables_or_breadcrumbs(tmp_path):
    harness = await _demo_harness(tmp_path)
    assert await _offered_tool_names(harness) == {"search", "read_concept", "follow_links"}


async def test_stored_tables_add_query_table_unless_its_toggle_is_off(tmp_path):
    harness = await _demo_harness(tmp_path)
    _store_a_table(harness)
    assert "query_table" in await _offered_tool_names(harness)
    assert "query_table" not in await _offered_tool_names(
        harness, parameters=AgenticParameters(query_table_tool=False)
    )


async def test_a_rows_as_text_index_never_offers_query_table(tmp_path):
    harness = await _demo_harness(tmp_path)
    rows_index_id = "recursive-1000-200-rows"
    await harness.pipeline().ingest(
        IngestionRequest(
            knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID,
            index_id=rows_index_id,
            chunking=RecursiveChunking(tabular_strategy=TabularStrategy.ROWS_AS_TEXT),
        )
    )
    _store_a_table(harness)
    assert "query_table" not in await _offered_tool_names(harness, index_id=rows_index_id)


async def test_a_breadcrumb_index_adds_read_document_unless_its_toggle_is_off(tmp_path):
    harness = await _demo_harness(tmp_path)
    await harness.pipeline().ingest(
        IngestionRequest(
            knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID,
            index_id=BREADCRUMB_INDEX_ID,
            chunking=RecursiveChunking(include_breadcrumb=True),
        )
    )
    assert "read_document" not in await _offered_tool_names(harness, index_id=BREADCRUMB_INDEX_ID)
    _write_travel_asset(harness)
    assert "read_document" not in await _offered_tool_names(harness)
    assert "read_document" in await _offered_tool_names(harness, index_id=BREADCRUMB_INDEX_ID)
    assert "read_document" not in await _offered_tool_names(
        harness,
        index_id=BREADCRUMB_INDEX_ID,
        parameters=AgenticParameters(read_document_tool=False),
    )


async def _read_travel_file(harness: TestHarness, parameters: AgenticParameters) -> str:
    query = RAGQuery(
        query="What did travel cost?",
        strategy="agentic",
        knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,),
        index_id=BREADCRUMB_INDEX_ID,
        parameters=StrategyParameterSet(agentic=parameters),
    )
    tools = await build_optional_agent_tools(harness.settings, harness.tracing).for_query(
        query,
        harness.components,
        parameters,
        ConceptLookup(
            loader=harness.knowledge_base_loader,
            knowledge_bases_directory=harness.settings.knowledge_bases_directory,
        ),
    )
    read_document = next(tool for tool in tools if isinstance(tool, ReadDocumentTool))
    context = AgentToolContext(
        knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,), index_id=BREADCRUMB_INDEX_ID
    )
    return (await read_document.run({"file_name": "travel.csv"}, context)).text


async def test_read_document_names_a_stored_table_only_while_query_table_is_offered(tmp_path):
    harness = await _demo_harness(tmp_path)
    await harness.pipeline().ingest(
        IngestionRequest(
            knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID,
            index_id=BREADCRUMB_INDEX_ID,
            chunking=RecursiveChunking(include_breadcrumb=True),
        )
    )
    _write_travel_asset(harness)
    _store_a_table(harness)
    assert await _read_travel_file(harness, AgenticParameters()) == stored_table_answer(
        (TRAVEL_TABLE_ID,)
    )
    assert await _read_travel_file(harness, AgenticParameters(query_table_tool=False)) == (
        "| Category | Amount |"
    )

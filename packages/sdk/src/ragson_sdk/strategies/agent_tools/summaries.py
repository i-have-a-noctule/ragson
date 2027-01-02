from ragson_sdk.core.parameters import ParameterCondition
from ragson_sdk.strategies.schemas import SEARCH_TOOL_ONLY, AgentToolNeed, AgentToolSummary

SEARCH_TOOL_SUMMARY = AgentToolSummary(
    name="search",
    label="Search",
    description=(
        "Searches the index with its own words and filters, as many times as Max searches allows."
    ),
    enabled_by=SEARCH_TOOL_ONLY,
)
TABLE_TOOL_SUMMARY = AgentToolSummary(
    name="query_table",
    label="Query a table",
    description=(
        "Counts, sums and filters the rows of a CSV or Excel table with read-only SQL. Just grep "
        "sees every table. The other architectures query a table after a search finds its card."
    ),
    need=AgentToolNeed.TABLES,
)
RANKED_TOOL_SUMMARIES = (SEARCH_TOOL_SUMMARY, TABLE_TOOL_SUMMARY)
JUST_GREP_TOOL_SUMMARIES = (
    AgentToolSummary(
        name="grep",
        label="Find text",
        description="Finds a text pattern in the files, line by line.",
    ),
    AgentToolSummary(
        name="glob",
        label="List files",
        description="Lists the files that match a name pattern.",
    ),
    AgentToolSummary(
        name="read_file",
        label="Read a file",
        description="Reads the lines of a file, from any line.",
    ),
    AgentToolSummary(
        name="read_document",
        label="Read a document",
        description="Reads the full text of a PDF, a slide deck or another original document.",
        enabled_by=ParameterCondition(parameter="read_document_tool", equals=True),
        need=AgentToolNeed.DOCUMENTS,
    ),
    TABLE_TOOL_SUMMARY.model_copy(
        update={"enabled_by": ParameterCondition(parameter="query_table_tool", equals=True)}
    ),
    AgentToolSummary(
        name="follow_links",
        label="Follow links",
        description="Goes to the files that a file links to.",
        need=AgentToolNeed.GRAPH_STORE,
    ),
)

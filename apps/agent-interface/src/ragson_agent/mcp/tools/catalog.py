from collections.abc import Awaitable, Callable
from typing import Final

from fastmcp import Context, FastMCP
from pydantic import JsonValue

from ragson_agent.api_client import RagsonApi
from ragson_agent.mcp.annotations import READ_ONLY
from ragson_agent.mcp.schemas.catalog import CATALOG_SECTIONS, CatalogReport, CatalogSection
from ragson_agent.mcp.services import services_of
from ragson_agent.mcp.tool_errors import api_errors_to_tool_errors


async def get_catalog(ctx: Context, sections: list[CatalogSection] | None = None) -> CatalogReport:
    """Read the options a comparison is built from. Leave sections out to read all of them.

    architectures: the RAG architectures and their parameters, for the contenders of
    create_experiment. query_enrichment: the techniques a contender turns on with a key in its
    query_enrichment object. index_options: the chunkers, how each file type is read and the
    organisers, for build_index and uploads. evaluators: the custom evaluators an experiment
    can add, and the placeholders their instructions hold.
    """
    api = services_of(ctx).api
    asked = CATALOG_SECTIONS if sections is None else tuple(sections)
    with api_errors_to_tool_errors():
        found = {section: await SECTION_READERS[section](api) for section in asked}
    return CatalogReport.model_validate(found)


async def _architectures(api: RagsonApi) -> JsonValue:
    return await api.get("/rag/strategies/parameters")


async def _query_enrichment(api: RagsonApi) -> JsonValue:
    return await api.get("/rag/query-enrichment")


async def _index_options(api: RagsonApi) -> JsonValue:
    return {
        "chunkers": await api.get("/knowledge-bases/chunkers"),
        "file_handling": await api.get("/knowledge-bases/file-handling"),
        "organisers": await api.get("/knowledge-bases/organisers"),
    }


async def _evaluators(api: RagsonApi) -> JsonValue:
    return await api.get("/evaluators")


SECTION_READERS: Final[dict[CatalogSection, Callable[[RagsonApi], Awaitable[JsonValue]]]] = {
    "architectures": _architectures,
    "query_enrichment": _query_enrichment,
    "index_options": _index_options,
    "evaluators": _evaluators,
}


def register_catalog_tools(mcp: FastMCP) -> None:
    mcp.tool(get_catalog, annotations=READ_ONLY)

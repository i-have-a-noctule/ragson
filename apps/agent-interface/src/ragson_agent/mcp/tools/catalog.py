from fastmcp import Context, FastMCP

from ragson_agent.mcp.annotations import READ_ONLY
from ragson_agent.mcp.schemas.common import ApiPayload
from ragson_agent.mcp.services import services_of
from ragson_agent.mcp.tool_errors import api_errors_to_tool_errors


async def list_architectures(ctx: Context) -> ApiPayload:
    """List the RAG architectures, whether each is available, and every tunable parameter.

    Use the parameter names and bounds when you build contenders for create_experiment.
    """
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        catalog = await services.api.get("/rag/strategies/parameters")
    return ApiPayload(result=catalog)


async def list_query_enrichment_techniques(ctx: Context) -> ApiPayload:
    """List the query enrichment techniques (routing, rewriting, decomposition, expansion,
    hypothetical answer) with their settings.

    A contender turns a technique on with a key in its query_enrichment object.
    """
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        techniques = await services.api.get("/rag/query-enrichment")
    return ApiPayload(result=techniques)


async def get_index_options(ctx: Context) -> ApiPayload:
    """List the chunkers and their parameters, how each file type is read, and the organisers
    that can sort uploaded documents. Read this before build_index or a draft."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        chunkers = await services.api.get("/knowledge-bases/chunkers")
        file_handling = await services.api.get("/knowledge-bases/file-handling")
        organisers = await services.api.get("/knowledge-bases/organisers")
    return ApiPayload(
        result={"chunkers": chunkers, "file_handling": file_handling, "organisers": organisers}
    )


def register_catalog_tools(mcp: FastMCP) -> None:
    mcp.tool(list_architectures, annotations=READ_ONLY)
    mcp.tool(list_query_enrichment_techniques, annotations=READ_ONLY)
    mcp.tool(get_index_options, annotations=READ_ONLY)

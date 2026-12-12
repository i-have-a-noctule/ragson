import sys

import httpx
from fastmcp import FastMCP

from ragson_agent.mcp.client_activity import ClientActivity, ClientActivityMiddleware
from ragson_agent.mcp.guidance import register_guidance
from ragson_agent.mcp.services import ServicesLifespan
from ragson_agent.mcp.status_route import register_status_route
from ragson_agent.mcp.tools.catalog import register_catalog_tools
from ragson_agent.mcp.tools.experiments import register_experiment_tools
from ragson_agent.mcp.tools.indexes import register_index_tools
from ragson_agent.mcp.tools.infrastructure import register_infrastructure_tools
from ragson_agent.mcp.tools.jobs import register_job_tools
from ragson_agent.mcp.tools.knowledge_bases import register_knowledge_base_tools
from ragson_agent.mcp.tools.providers import register_provider_tools
from ragson_agent.mcp.tools.query import register_query_tools
from ragson_agent.mcp.tools.records import register_record_tools
from ragson_agent.mcp.tools.status import register_status_tools
from ragson_agent.mcp.tools.testsets import register_testset_tools
from ragson_agent.settings import AgentSettings
from ragson_agent.startup_banner import write_startup_banner

SERVER_NAME = "ragson"
INSTRUCTIONS = """Ragson compares RAG pipeline configurations on the same testset.
Start with get_status. The usual order: a knowledge base (upload_documents, then
finish_draft), an index (build_index), a testset (create_testset), then an experiment
(create_experiment) and its result (get_experiment). Read a long job with get_job.
Every tool that creates or tracks work returns a UI URL: give it to the user. You never
handle secrets: for a connection that needs one, prepare_provider_connection returns a
command for the user to run in a terminal."""


def build_server(
    settings: AgentSettings, *, transport: httpx.AsyncBaseTransport | None = None
) -> FastMCP:
    mcp = FastMCP(
        SERVER_NAME,
        instructions=INSTRUCTIONS,
        lifespan=ServicesLifespan(settings=settings, transport=transport),
    )
    activity = ClientActivity()
    mcp.add_middleware(ClientActivityMiddleware(activity))
    register_status_route(mcp, server_name=SERVER_NAME, settings=settings, activity=activity)
    register_status_tools(mcp)
    register_catalog_tools(mcp)
    register_knowledge_base_tools(mcp)
    register_index_tools(mcp)
    register_testset_tools(mcp)
    register_experiment_tools(mcp)
    register_query_tools(mcp)
    register_job_tools(mcp)
    register_record_tools(mcp)
    register_provider_tools(mcp)
    register_infrastructure_tools(mcp)
    register_guidance(mcp)
    return mcp


def main() -> None:
    settings = AgentSettings()
    if settings.startup_banner:
        write_startup_banner(sys.stderr)
    build_server(settings).run(
        transport="http", host=settings.mcp_host, port=settings.mcp_port, path="/mcp"
    )

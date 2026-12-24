import sys
from datetime import timedelta
from pathlib import Path

import httpx
from fastmcp import FastMCP
from fastmcp.skills.provider import SkillsDirectoryProvider
from fastmcp_tasks import TasksExtension

from ragson_cli.mcp.client_activity import ClientActivity, ClientActivityMiddleware
from ragson_cli.mcp.services import ServicesLifespan
from ragson_cli.mcp.status_route import register_status_route
from ragson_cli.mcp.tool_activity import ToolActivityMiddleware
from ragson_cli.mcp.tools.entity_graphs import register_entity_graph_tools
from ragson_cli.mcp.tools.evaluators import register_evaluator_tools
from ragson_cli.mcp.tools.experiments import register_experiment_tools
from ragson_cli.mcp.tools.indexes import register_index_tools
from ragson_cli.mcp.tools.knowledge_bases import register_knowledge_base_tools
from ragson_cli.mcp.tools.query import register_query_tools
from ragson_cli.mcp.tools.records import register_record_tools
from ragson_cli.mcp.tools.status import register_status_tools
from ragson_cli.mcp.tools.testsets import register_testset_tools
from ragson_cli.settings import AgentSettings
from ragson_cli.startup_banner import write_startup_banner

SERVER_NAME = "ragson"
# A task keeps its result this long after it ends; an experiment can run for hours.
TASK_RESULT_TTL = timedelta(days=1)
SKILLS_DIRECTORY = Path(__file__).parent / "skills"
INSTRUCTIONS = """Ragson compares RAG pipeline configurations on the same testset.
Start with get_status; its catalog sections list the options a comparison is built from.
The usual order: a knowledge base (upload_documents: upload, then publish), an index
(build_index), a testset (create_testset), then an experiment (create_experiment) and its
result (get_experiment). Read a long job with the read tool its next_step names.
The entity_graph strategy also needs the entity graph of its index (build_entity_graph).
The ragson skill holds each workflow step by step: read skill://ragson/SKILL.md, then the
actions/<action>.md file it names. Ask the user open decisions with your question tool.
Every tool that creates or tracks work returns a UI URL: give it to the user.
Models and stores are set in the console, never through these tools."""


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
    mcp.add_middleware(ToolActivityMiddleware())
    mcp.add_extension(TasksExtension(execution_ttl=TASK_RESULT_TTL))
    mcp.add_provider(SkillsDirectoryProvider(SKILLS_DIRECTORY))
    register_status_route(mcp, server_name=SERVER_NAME, settings=settings, activity=activity)
    register_status_tools(mcp)
    register_knowledge_base_tools(mcp)
    register_index_tools(mcp)
    register_entity_graph_tools(mcp)
    register_testset_tools(mcp)
    register_experiment_tools(mcp)
    register_query_tools(mcp)
    register_record_tools(mcp)
    register_evaluator_tools(mcp)
    return mcp


def main() -> None:
    settings = AgentSettings()
    if settings.startup_banner:
        write_startup_banner(sys.stderr)
    build_server(settings).run(
        transport="http", host=settings.mcp_host, port=settings.mcp_port, path="/mcp"
    )

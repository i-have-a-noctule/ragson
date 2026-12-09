from fastmcp import Context, FastMCP
from pydantic import JsonValue

from ragson_agent.errors import BackendUnreachableError
from ragson_agent.mcp.annotations import READ_ONLY
from ragson_agent.mcp.commands import RUN_FROM_REPOSITORY_ROOT, SETUP_COMMAND
from ragson_agent.mcp.schemas.status import HealthView, InboxListing, RagsonStatus, SessionView
from ragson_agent.mcp.services import AgentServices, services_of
from ragson_agent.mcp.tool_errors import START_RAGSON_HINT, api_errors_to_tool_errors


async def get_status(ctx: Context) -> RagsonStatus:
    """Check that Ragson runs, whether the first admin exists and which models and stores are set.

    Call this first. Follow next_steps before you create anything.
    """
    return await current_status(services_of(ctx))


async def current_status(services: AgentServices) -> RagsonStatus:
    try:
        health = HealthView.model_validate(await services.api.get("/health"))
        session = SessionView.model_validate(await services.api.get("/auth/session"))
    except BackendUnreachableError:
        return _unreachable_status(services)
    if session.setup_required:
        return RagsonStatus(
            reachable=True,
            setup_required=True,
            health=health,
            role_defaults=None,
            store_defaults=None,
            web_url=services.settings.web_url,
            next_steps=[
                f"Ask the user to run `{SETUP_COMMAND}` in a terminal to create the first admin. "
                f"{RUN_FROM_REPOSITORY_ROOT}"
            ],
        )
    with api_errors_to_tool_errors():
        role_defaults = await services.api.get("/providers/defaults")
        store_defaults = await services.api.get("/infrastructure/defaults")
    return RagsonStatus(
        reachable=True,
        setup_required=False,
        health=health,
        role_defaults=role_defaults,
        store_defaults=store_defaults,
        web_url=services.settings.web_url,
        next_steps=_next_steps_of(health, role_defaults, services),
    )


def _unreachable_status(services: AgentServices) -> RagsonStatus:
    return RagsonStatus(
        reachable=False,
        setup_required=False,
        health=None,
        role_defaults=None,
        store_defaults=None,
        web_url=services.settings.web_url,
        next_steps=[f"Ragson does not answer at {services.settings.api_url}. {START_RAGSON_HINT}"],
    )


def _next_steps_of(
    health: HealthView, role_defaults: JsonValue, services: AgentServices
) -> list[str]:
    steps: list[str] = []
    if health.status != "ok":
        steps.append("A store is down: open the Storage screen and fix the failing connection.")
    if _has_missing_role(role_defaults):
        steps.append(
            "A model role has no default. Call list_provider_connections, then "
            f"prepare_provider_connection or set_role_defaults. Models: {services.urls.models()}"
        )
    if not steps:
        steps.append("Ready. Call list_knowledge_bases to see what you can compare.")
    return steps


def _has_missing_role(role_defaults: JsonValue) -> bool:
    if not isinstance(role_defaults, dict):
        return False
    sources = role_defaults.get("sources")
    return isinstance(sources, dict) and "none" in sources.values()


async def list_inbox_files(ctx: Context) -> InboxListing:
    """List the files the user put in the inbox folder (data/inbox).

    Uploads read only these files. Ask the user to copy documents there first.
    """
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        files = services.inbox.list_files()
    return InboxListing(
        inbox_directory=str(services.settings.inbox_directory),
        files=files,
        next_step=(
            "Pass these paths to create_knowledge_base_draft, add_documents or import_testset_file."
            if files
            else "The inbox is empty: ask the user to copy the documents into data/inbox."
        ),
    )


def register_status_tools(mcp: FastMCP) -> None:
    mcp.tool(get_status, annotations=READ_ONLY)
    mcp.tool(list_inbox_files, annotations=READ_ONLY)

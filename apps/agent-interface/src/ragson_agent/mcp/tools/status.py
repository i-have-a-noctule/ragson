from fastmcp import Context, FastMCP
from pydantic import JsonValue

from ragson_agent.errors import BackendUnreachableError, MissingInboxError
from ragson_agent.mcp.annotations import READ_ONLY
from ragson_agent.mcp.commands import RUN_FROM_REPOSITORY_ROOT, SETUP_COMMAND
from ragson_agent.mcp.schemas.status import HealthView, RagsonStatus, SessionView
from ragson_agent.mcp.services import AgentServices, services_of
from ragson_agent.mcp.tool_errors import START_RAGSON_HINT, api_errors_to_tool_errors
from ragson_agent.schemas import InboxFile


async def get_status(ctx: Context) -> RagsonStatus:
    """Check that Ragson runs, whether the first admin exists, which models and stores are set,
    the experiment defaults and the files in the inbox folder (data/inbox).

    Call this first. Follow next_steps before you create anything.
    """
    return await _current_status(services_of(ctx))


async def _current_status(services: AgentServices) -> RagsonStatus:
    inbox_files = _inbox_files(services)
    inbox_steps = _inbox_steps(services, inbox_files)
    try:
        health = HealthView.model_validate(await services.api.get("/health"))
        session = SessionView.model_validate(await services.api.get("/auth/session"))
    except BackendUnreachableError:
        return _unreachable_status(services, inbox_files)
    if session.setup_required:
        return RagsonStatus(
            reachable=True,
            setup_required=True,
            health=health,
            role_defaults=None,
            store_defaults=None,
            execution_defaults=None,
            inbox_directory=str(services.settings.inbox_directory),
            inbox_files=inbox_files or [],
            web_url=services.settings.web_url,
            next_steps=[
                f"Ask the user to run `{SETUP_COMMAND}` in a terminal to create the first admin. "
                f"{RUN_FROM_REPOSITORY_ROOT}"
            ],
        )
    with api_errors_to_tool_errors():
        role_defaults = await services.api.get("/providers/defaults")
        store_defaults = await services.api.get("/infrastructure/defaults")
        execution_defaults = await services.api.get("/experiments/execution-defaults")
    return RagsonStatus(
        reachable=True,
        setup_required=False,
        health=health,
        role_defaults=role_defaults,
        store_defaults=store_defaults,
        execution_defaults=execution_defaults,
        inbox_directory=str(services.settings.inbox_directory),
        inbox_files=inbox_files or [],
        web_url=services.settings.web_url,
        next_steps=_next_steps_of(health, role_defaults, services) + inbox_steps,
    )


def _unreachable_status(
    services: AgentServices, inbox_files: list[InboxFile] | None
) -> RagsonStatus:
    return RagsonStatus(
        reachable=False,
        setup_required=False,
        health=None,
        role_defaults=None,
        store_defaults=None,
        execution_defaults=None,
        inbox_directory=str(services.settings.inbox_directory),
        inbox_files=inbox_files or [],
        web_url=services.settings.web_url,
        next_steps=[f"Ragson does not answer at {services.settings.api_url}. {START_RAGSON_HINT}"],
    )


def _inbox_files(services: AgentServices) -> list[InboxFile] | None:
    """The inbox files, or None when the inbox folder does not exist."""
    try:
        return services.inbox.list_files()
    except MissingInboxError:
        return None


def _inbox_steps(services: AgentServices, inbox_files: list[InboxFile] | None) -> list[str]:
    if inbox_files is None:
        return [
            f"The inbox folder {services.settings.inbox_directory} does not exist: ask the user "
            "to create it and copy the documents to compare into it."
        ]
    return []


def _next_steps_of(
    health: HealthView, role_defaults: JsonValue, services: AgentServices
) -> list[str]:
    steps: list[str] = []
    if health.status != "ok":
        steps.append(
            "A store is down: ask the user to fix the failing connection on the Storage screen: "
            f"{services.urls.storage()}"
        )
    if _has_missing_role(role_defaults):
        steps.append(
            "A model role has no default: ask the user to set it on the Models screen: "
            f"{services.urls.models()}"
        )
    if not steps:
        steps.append("Ready. Call get_knowledge_base to see what you can compare.")
    return steps


def _has_missing_role(role_defaults: JsonValue) -> bool:
    if not isinstance(role_defaults, dict):
        return False
    sources = role_defaults.get("sources")
    return isinstance(sources, dict) and "none" in sources.values()


def register_status_tools(mcp: FastMCP) -> None:
    mcp.tool(get_status, annotations=READ_ONLY)

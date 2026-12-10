from pydantic import JsonValue

from ragson_agent.mcp.schemas.common import ApiReadModel, ToolOutput
from ragson_agent.schemas import InboxFile


class HealthView(ApiReadModel):
    status: str
    vector_store: bool
    database: bool
    lexical_store: bool
    graph_store: bool | None = None
    knowledge_bases: str


class SessionView(ApiReadModel):
    setup_required: bool


class RagsonStatus(ToolOutput):
    reachable: bool
    setup_required: bool
    health: HealthView | None
    role_defaults: JsonValue
    store_defaults: JsonValue
    web_url: str
    next_steps: list[str]


class InboxListing(ToolOutput):
    inbox_directory: str
    files: list[InboxFile]
    next_step: str

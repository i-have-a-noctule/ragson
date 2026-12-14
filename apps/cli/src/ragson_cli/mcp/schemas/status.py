from pydantic import Field, JsonValue

from ragson_cli.mcp.schemas.catalog import CatalogReport
from ragson_cli.mcp.schemas.common import ApiReadModel, ToolOutput
from ragson_cli.schemas import InboxFile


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
    execution_defaults: JsonValue = Field(
        description="The parallel runs and provider attempts of an experiment, with their bounds."
    )
    inbox_directory: str
    inbox_files: list[InboxFile] = Field(
        description="The files uploads can read: pass their paths to upload_documents."
    )
    web_url: str
    catalog: CatalogReport | None = Field(
        default=None, description="The catalog sections that the call asked for."
    )
    next_steps: list[str]

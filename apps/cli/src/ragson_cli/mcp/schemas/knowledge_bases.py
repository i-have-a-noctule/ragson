from typing import Annotated, Literal

from pydantic import Field, JsonValue, computed_field

from ragson_cli.mcp.index_references import IndexReference, index_delete_id
from ragson_cli.mcp.schemas.common import (
    ApiReadModel,
    ProgressView,
    ProviderSelection,
    ToolOutput,
)
from ragson_cli.mcp.schemas.entity_graphs import EntityGraphView

DEFAULT_INDEX_ID = "default"


class KnowledgeBaseRow(ApiReadModel):
    id: str
    name: str | None = None
    description: str | None = None
    origin: str
    ingested: bool
    documents: int
    chunks: int
    embedding_model: str | None = None
    last_ingestion_error: str | None = None


class KnowledgeBaseListing(ToolOutput):
    knowledge_bases: list[KnowledgeBaseRow]
    urls: dict[str, str]


class IndexRow(ApiReadModel):
    index_id: str
    is_default: bool
    status: str
    chunker: str | None = None
    options: dict[str, JsonValue] = Field(default_factory=dict[str, JsonValue])
    chunks: int = 0
    embedding_model: str | None = None
    vector_store_connection_id: str
    vector_store_name: str | None = None
    in_default_vector_store: bool | None = None
    error: str | None = None
    progress: ProgressView | None = None
    entity_graph: EntityGraphView | None = Field(
        default=None, description="None while the index is not ready."
    )

    @computed_field(description="Pass it to delete with kind indexes. Copy it, never build it.")
    @property
    def delete_id(self) -> str | None:
        if self.embedding_model is None:
            return None
        return index_delete_id(
            IndexReference(self.index_id, self.embedding_model, self.vector_store_connection_id)
        )


class FileRow(ApiReadModel):
    path: str
    kind: str
    title: str
    characters: int


class DraftView(ApiReadModel):
    knowledge_base_id: str
    title: str
    mode: str
    status: str
    error: str | None = None
    progress: ProgressView | None = None
    files: list[JsonValue] = Field(default_factory=list[JsonValue])
    tree: list[JsonValue] = Field(default_factory=list[JsonValue])
    findings: list[JsonValue] = Field(default_factory=list[JsonValue])
    ignored_files: list[str] = Field(default_factory=list[str])


class DraftState(ToolOutput):
    knowledge_base_id: str
    title: str
    mode: str
    status: str
    error: str | None
    progress: ProgressView | None
    uploaded_files: int
    bundle_entries: int
    findings: int
    ignored_files: list[str]
    review_url: str
    next_step: str


class KnowledgeBaseDetail(ToolOutput):
    knowledge_base: KnowledgeBaseRow | None = Field(
        description="None while the first draft of a new knowledge base is not published."
    )
    indexes: list[IndexRow]
    file_count: int
    files: list[FileRow]
    draft: DraftState | None
    url: str
    indexes_url: str


class FileContentView(ApiReadModel):
    path: str
    content: str


class FileContent(ToolOutput):
    path: str
    content: str
    truncated: bool


class IndexBuildView(ApiReadModel):
    knowledge_base_id: str
    index_id: str
    status: str
    vector_store_connection_id: str


InboxPaths = Annotated[
    list[str], Field(min_length=1, description="Paths relative to the inbox folder.")
]


class NewDocuments(ToolOutput):
    """Inbox files that start a new knowledge base."""

    kind: Literal["new"] = "new"
    inbox_paths: InboxPaths
    title: str | None = None
    composer: str | None = Field(
        default=None,
        description=(
            "An organiser from the index_options catalog of get_status; none keeps files flat."
        ),
    )
    language_model: ProviderSelection | None = Field(
        default=None, description="The model the organiser uses."
    )


class AddedDocuments(ToolOutput):
    """Inbox files added to an uploaded knowledge base."""

    kind: Literal["add"] = "add"
    inbox_paths: InboxPaths


class OkfBundle(ToolOutput):
    """An OKF bundle folder in the inbox, imported as it is."""

    kind: Literal["okf_bundle"] = "okf_bundle"
    inbox_folder: str = Field(min_length=1, description="A folder inside the inbox.")
    title: str | None = None


UploadSource = Annotated[NewDocuments | AddedDocuments | OkfBundle, Field(discriminator="kind")]
DraftAction = Literal["upload", "publish", "discard"]

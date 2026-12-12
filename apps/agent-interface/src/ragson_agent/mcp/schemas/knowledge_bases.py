from pydantic import BaseModel, Field, JsonValue, computed_field

from ragson_agent.mcp.index_references import IndexReference, index_delete_id
from ragson_agent.mcp.schemas.common import ApiReadModel, ProgressView, ToolOutput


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
    chunks: int = 0
    embedding_model: str | None = None
    vector_store_connection_id: str
    vector_store_name: str | None = None
    in_default_vector_store: bool | None = None
    error: str | None = None
    progress: ProgressView | None = None

    @computed_field(description="Pass it to delete with kind indexes. Copy it, never build it.")
    @property
    def delete_id(self) -> str | None:
        if self.embedding_model is None:
            return None
        return index_delete_id(
            IndexReference(self.index_id, self.embedding_model, self.vector_store_connection_id)
        )


class IndexToDelete(BaseModel):
    index_id: str = Field(min_length=1, description="An index id from list_indexes.")
    embedding_model: str = Field(
        min_length=1, description="The embedding model of that index, from list_indexes."
    )
    vector_store_connection_id: str = Field(
        min_length=1, description="The vector store of that index, from list_indexes."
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

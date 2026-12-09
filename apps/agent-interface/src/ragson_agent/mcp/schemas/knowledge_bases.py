from pydantic import Field, JsonValue

from ragson_agent.mcp.schemas.common import ApiReadModel, ToolOutput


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
    error: str | None = None
    progress: dict[str, str | int | None] | None = None


class FileRow(ApiReadModel):
    path: str
    kind: str
    title: str
    characters: int


class KnowledgeBaseDetail(ToolOutput):
    knowledge_base: KnowledgeBaseRow
    indexes: list[IndexRow]
    file_count: int
    files: list[FileRow]
    url: str
    indexes_url: str


class DraftView(ApiReadModel):
    knowledge_base_id: str
    title: str
    mode: str
    status: str
    error: str | None = None
    progress: dict[str, str | int | None] | None = None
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
    progress: dict[str, str | int | None] | None
    uploaded_files: int
    bundle_entries: int
    findings: int
    ignored_files: list[str]
    review_url: str
    next_step: str


class FileContentView(ApiReadModel):
    path: str
    content: str


class FileContent(ToolOutput):
    path: str
    content: str
    truncated: bool

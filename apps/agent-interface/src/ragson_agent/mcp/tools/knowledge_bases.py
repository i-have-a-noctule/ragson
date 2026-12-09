import mimetypes
from pathlib import Path
from typing import Annotated
from urllib.parse import quote

from fastmcp import Context, FastMCP
from pydantic import Field

from ragson_agent.mcp.annotations import CHANGES, CREATES, DESTRUCTIVE, READ_ONLY
from ragson_agent.mcp.payloads import items_of, segment
from ragson_agent.mcp.schemas.common import ApiPayload, ProviderSelection
from ragson_agent.mcp.schemas.knowledge_bases import (
    DraftState,
    DraftView,
    FileContent,
    FileContentView,
    FileRow,
    IndexRow,
    KnowledgeBaseDetail,
    KnowledgeBaseListing,
    KnowledgeBaseRow,
)
from ragson_agent.mcp.services import AgentServices, services_of
from ragson_agent.mcp.tool_errors import api_errors_to_tool_errors
from ragson_agent.schemas import UploadFile

LISTED_FILES = 50
FILE_CONTENT_CHARACTERS = 20_000
DEFAULT_CONTENT_TYPE = "application/octet-stream"
ACTIVE_DRAFT_STATUSES = frozenset({"pending", "converting", "composing", "validating"})

KnowledgeBaseId = Annotated[str, Field(min_length=1, description="The knowledge base id.")]
InboxPaths = Annotated[
    list[str], Field(min_length=1, description="Paths relative to the inbox folder.")
]


async def list_knowledge_bases(ctx: Context) -> KnowledgeBaseListing:
    """List the knowledge bases with their documents, chunks and embedding model."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        rows = await services.api.get("/knowledge-bases")
    knowledge_bases = [KnowledgeBaseRow.model_validate(row) for row in items_of(rows)]
    return KnowledgeBaseListing(
        knowledge_bases=knowledge_bases,
        urls={row.id: services.urls.knowledge_base(row.id) for row in knowledge_bases},
    )


async def get_knowledge_base(
    knowledge_base_id: KnowledgeBaseId, ctx: Context
) -> KnowledgeBaseDetail:
    """Read one knowledge base: its state, every index (with its embedding model) and its files."""
    services = services_of(ctx)
    path = _knowledge_base_path(knowledge_base_id)
    with api_errors_to_tool_errors():
        status = await services.api.get(f"{path}/status")
        indexes = await services.api.get(f"{path}/indexes", params={"every_embedding_model": True})
        files = await services.api.get(f"{path}/files")
    file_rows = [FileRow.model_validate(row) for row in items_of(files)]
    return KnowledgeBaseDetail(
        knowledge_base=KnowledgeBaseRow.model_validate(status),
        indexes=[IndexRow.model_validate(row) for row in items_of(indexes)],
        file_count=len(file_rows),
        files=file_rows[:LISTED_FILES],
        url=services.urls.knowledge_base(knowledge_base_id),
        indexes_url=services.urls.knowledge_base(knowledge_base_id, tab="indexes"),
    )


async def create_knowledge_base_draft(
    knowledge_base_id: KnowledgeBaseId,
    inbox_paths: InboxPaths,
    ctx: Context,
    title: str | None = None,
    composer: Annotated[
        str | None, Field(description="An organiser from get_index_options; none keeps files flat.")
    ] = None,
    language_model: ProviderSelection | None = None,
) -> DraftState:
    """Upload inbox files as a new knowledge base draft. Returns at once.

    Poll get_knowledge_base_draft until status is ready, then give the user review_url and call
    publish_knowledge_base_draft.
    """
    services = services_of(ctx)
    form: dict[str, str] = {}
    if title:
        form["title"] = title
    if composer:
        form["composer"] = composer
    if language_model:
        form["llm_connection_id"] = language_model.connection_id
        form["llm_model"] = language_model.model
    with api_errors_to_tool_errors():
        uploads = _uploads_of(services, inbox_paths, field_name="files")
        draft = await services.api.upload(
            f"{_knowledge_base_path(knowledge_base_id)}/draft", files=uploads, form=form
        )
    return _draft_state(services, DraftView.model_validate(draft))


async def add_documents(
    knowledge_base_id: KnowledgeBaseId, inbox_paths: InboxPaths, ctx: Context
) -> DraftState:
    """Add inbox files to an uploaded knowledge base. The server opens a draft with them.

    Poll get_knowledge_base_draft, then publish_knowledge_base_draft.
    """
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        uploads = _uploads_of(services, inbox_paths, field_name="files")
        draft = await services.api.upload(
            f"{_knowledge_base_path(knowledge_base_id)}/draft", files=uploads
        )
    return _draft_state(services, DraftView.model_validate(draft))


async def import_okf_bundle(
    knowledge_base_id: KnowledgeBaseId,
    inbox_folder: Annotated[str, Field(min_length=1, description="A folder inside the inbox.")],
    ctx: Context,
    title: str | None = None,
) -> DraftState:
    """Import an OKF bundle folder from the inbox as a knowledge base draft."""
    services = services_of(ctx)
    prefix = inbox_folder.strip("/") + "/"
    with api_errors_to_tool_errors():
        bundle_paths = [
            file.path for file in services.inbox.list_files() if file.path.startswith(prefix)
        ]
        uploads = _uploads_of(services, bundle_paths, field_name="files")
        form: dict[str, str | list[str]] = {
            "relative_paths": [path.removeprefix(prefix) for path in bundle_paths]
        }
        if title:
            form["title"] = title
        draft = await services.api.upload(
            f"{_knowledge_base_path(knowledge_base_id)}/draft/import", files=uploads, form=form
        )
    return _draft_state(services, DraftView.model_validate(draft))


async def get_knowledge_base_draft(knowledge_base_id: KnowledgeBaseId, ctx: Context) -> DraftState:
    """Read the state of a knowledge base draft: status, progress, findings and the review URL."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        draft = await services.api.get(f"{_knowledge_base_path(knowledge_base_id)}/draft")
    return _draft_state(services, DraftView.model_validate(draft))


async def publish_knowledge_base_draft(
    knowledge_base_id: KnowledgeBaseId, ctx: Context
) -> DraftState:
    """Publish a ready draft. Then build its first index with build_index."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        draft = await services.api.post(f"{_knowledge_base_path(knowledge_base_id)}/draft/publish")
    return _draft_state(services, DraftView.model_validate(draft))


async def discard_knowledge_base_draft(
    knowledge_base_id: KnowledgeBaseId, ctx: Context
) -> ApiPayload:
    """Discard a draft and its uploaded files. The published knowledge base stays."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        await services.api.delete(f"{_knowledge_base_path(knowledge_base_id)}/draft")
    return ApiPayload(result={"discarded": knowledge_base_id})


async def read_knowledge_base_file(
    knowledge_base_id: KnowledgeBaseId,
    file_path: Annotated[str, Field(min_length=1, description="A path from get_knowledge_base.")],
    ctx: Context,
    *,
    from_draft: bool = False,
) -> FileContent:
    """Read one file of a knowledge base (or of its draft), cut to 20,000 characters."""
    services = services_of(ctx)
    folder = "draft/files" if from_draft else "files"
    with api_errors_to_tool_errors():
        file = await services.api.get(
            f"{_knowledge_base_path(knowledge_base_id)}/{folder}/{quote(file_path)}"
        )
    text = FileContentView.model_validate(file).content
    return FileContent(
        path=file_path,
        content=text[:FILE_CONTENT_CHARACTERS],
        truncated=len(text) > FILE_CONTENT_CHARACTERS,
    )


async def update_knowledge_base(
    knowledge_base_id: KnowledgeBaseId,
    name: Annotated[str, Field(min_length=1)],
    ctx: Context,
    description: str | None = None,
    text_language: str | None = None,
) -> ApiPayload:
    """Rename a knowledge base, or change its description or text language."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        status = await services.api.patch(
            _knowledge_base_path(knowledge_base_id),
            json={"name": name, "description": description, "text_language": text_language},
        )
    return ApiPayload(
        result=status, ui_url=services.urls.knowledge_base(knowledge_base_id, tab="details")
    )


async def delete_knowledge_bases(
    knowledge_base_ids: Annotated[list[str], Field(min_length=1)], ctx: Context
) -> ApiPayload:
    """Delete knowledge bases with their indexes. This cannot be undone: confirm with the user."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        outcome = await services.api.post(
            "/knowledge-bases/batch-delete", json={"knowledge_base_ids": knowledge_base_ids}
        )
    return ApiPayload(result=outcome)


def _knowledge_base_path(knowledge_base_id: str) -> str:
    return f"/knowledge-bases/{segment(knowledge_base_id)}"


def _uploads_of(
    services: AgentServices, inbox_paths: list[str], *, field_name: str
) -> list[UploadFile]:
    return [_upload_of(services.inbox.resolve(path), field_name) for path in inbox_paths]


def _upload_of(path: Path, field_name: str) -> UploadFile:
    content_type, _ = mimetypes.guess_type(path.name)
    return UploadFile(
        field_name=field_name,
        file_name=path.name,
        content=path.read_bytes(),
        content_type=content_type or DEFAULT_CONTENT_TYPE,
    )


def _draft_state(services: AgentServices, draft: DraftView) -> DraftState:
    return DraftState(
        knowledge_base_id=draft.knowledge_base_id,
        title=draft.title,
        mode=draft.mode,
        status=draft.status,
        error=draft.error,
        progress=draft.progress,
        uploaded_files=len(draft.files),
        bundle_entries=len(draft.tree),
        findings=len(draft.findings),
        ignored_files=draft.ignored_files,
        review_url=services.urls.knowledge_base_draft(draft.knowledge_base_id),
        next_step=_draft_next_step(services, draft),
    )


def _draft_next_step(services: AgentServices, draft: DraftView) -> str:
    if draft.status in ACTIVE_DRAFT_STATUSES:
        return "Call get_knowledge_base_draft again until status is ready."
    if draft.status == "ready":
        return "Give the user review_url. When they agree, call publish_knowledge_base_draft."
    if draft.status == "published":
        return (
            "Published. Call get_index_options, then build_index. The user can also choose "
            f"the chunking at {services.urls.knowledge_base_chunking(draft.knowledge_base_id)}"
        )
    if draft.status == "failed":
        return f"The draft failed: {draft.error}. Fix the files, then discard and start again."
    return "Call get_knowledge_base_draft again."


def register_knowledge_base_tools(mcp: FastMCP) -> None:
    mcp.tool(list_knowledge_bases, annotations=READ_ONLY)
    mcp.tool(get_knowledge_base, annotations=READ_ONLY)
    mcp.tool(create_knowledge_base_draft, annotations=CREATES)
    mcp.tool(add_documents, annotations=CREATES)
    mcp.tool(import_okf_bundle, annotations=CREATES)
    mcp.tool(get_knowledge_base_draft, annotations=READ_ONLY)
    mcp.tool(publish_knowledge_base_draft, annotations=CHANGES)
    mcp.tool(discard_knowledge_base_draft, annotations=DESTRUCTIVE)
    mcp.tool(read_knowledge_base_file, annotations=READ_ONLY)
    mcp.tool(update_knowledge_base, annotations=CHANGES)
    mcp.tool(delete_knowledge_bases, annotations=DESTRUCTIVE)

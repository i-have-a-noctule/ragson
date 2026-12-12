import mimetypes
from http import HTTPStatus
from pathlib import Path
from typing import Annotated
from urllib.parse import quote

from fastmcp import Context, FastMCP
from pydantic import Field, JsonValue

from ragson_agent.errors import RagsonApiError
from ragson_agent.mcp.annotations import CHANGES, CREATES, DESTRUCTIVE, READ_ONLY
from ragson_agent.mcp.errors import UnknownKnowledgeBaseError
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


async def get_knowledge_base(
    ctx: Context,
    knowledge_base_id: Annotated[
        str | None, Field(description="Leave it out to list every knowledge base.")
    ] = None,
) -> KnowledgeBaseListing | KnowledgeBaseDetail:
    """List the knowledge bases, or read one: its state, every index with its build status and
    embedding model, its first 50 files and its draft.

    A building index shows its progress here.
    """
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        if knowledge_base_id is None:
            return await _knowledge_base_listing(services)
        return await _knowledge_base_detail(services, knowledge_base_id)


async def _knowledge_base_listing(services: AgentServices) -> KnowledgeBaseListing:
    rows = await services.api.get("/knowledge-bases")
    knowledge_bases = [KnowledgeBaseRow.model_validate(row) for row in items_of(rows)]
    return KnowledgeBaseListing(
        knowledge_bases=knowledge_bases,
        urls={row.id: services.urls.knowledge_base(row.id) for row in knowledge_bases},
    )


async def _knowledge_base_detail(
    services: AgentServices, knowledge_base_id: str
) -> KnowledgeBaseDetail:
    path = _knowledge_base_path(knowledge_base_id)
    draft = await _read_if_found(services, f"{path}/draft")
    status = await _read_if_found(services, f"{path}/status")
    if status is None and draft is None:
        raise UnknownKnowledgeBaseError(knowledge_base_id=knowledge_base_id)
    draft_state = None if draft is None else _draft_state(services, DraftView.model_validate(draft))
    if status is None:
        return KnowledgeBaseDetail(
            knowledge_base=None,
            indexes=[],
            file_count=0,
            files=[],
            draft=draft_state,
            url=services.urls.knowledge_base_draft(knowledge_base_id),
            indexes_url=services.urls.knowledge_base(knowledge_base_id, tab="indexes"),
        )
    indexes = await services.api.get(f"{path}/indexes", params={"every_embedding_model": True})
    files = await services.api.get(f"{path}/files")
    file_rows = [FileRow.model_validate(row) for row in items_of(files)]
    return KnowledgeBaseDetail(
        knowledge_base=KnowledgeBaseRow.model_validate(status),
        indexes=[IndexRow.model_validate(row) for row in items_of(indexes)],
        file_count=len(file_rows),
        files=file_rows[:LISTED_FILES],
        draft=draft_state,
        url=services.urls.knowledge_base(knowledge_base_id),
        indexes_url=services.urls.knowledge_base(knowledge_base_id, tab="indexes"),
    )


async def _read_if_found(services: AgentServices, path: str) -> JsonValue:
    try:
        return await services.api.get(path)
    except RagsonApiError as error:
        if error.status_code == HTTPStatus.NOT_FOUND:
            return None
        raise


async def create_knowledge_base_draft(
    knowledge_base_id: KnowledgeBaseId,
    inbox_paths: InboxPaths,
    ctx: Context,
    title: str | None = None,
    composer: Annotated[
        str | None, Field(description="An organiser from get_catalog; none keeps files flat.")
    ] = None,
    language_model: ProviderSelection | None = None,
) -> DraftState:
    """Upload inbox files as a new knowledge base draft. Returns at once.

    Call get_knowledge_base until its draft status is ready, then give the user review_url and call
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

    Call get_knowledge_base until its draft is ready, then publish_knowledge_base_draft.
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
    with api_errors_to_tool_errors():
        folder = services.inbox.resolve_folder(inbox_folder)
        bundle_files = services.inbox.files_under(inbox_folder)
        uploads = [_upload_of(path, "files") for path in bundle_files]
        form: dict[str, str | list[str]] = {
            "relative_paths": [path.relative_to(folder).as_posix() for path in bundle_files]
        }
        if title:
            form["title"] = title
        draft = await services.api.upload(
            f"{_knowledge_base_path(knowledge_base_id)}/draft/import", files=uploads, form=form
        )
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
        return "Call get_knowledge_base again until the draft status is ready."
    if draft.status == "ready":
        return "Give the user review_url. When they agree, call publish_knowledge_base_draft."
    if draft.status == "published":
        chunking_url = services.urls.knowledge_base_chunking(draft.knowledge_base_id)
        return (
            "Published. Call get_catalog for the index options, then build_index. The user can "
            f"also choose the chunking at {chunking_url}"
        )
    if draft.status == "failed":
        return f"The draft failed: {draft.error}. Fix the files, then discard and start again."
    return "Call get_knowledge_base again."


def register_knowledge_base_tools(mcp: FastMCP) -> None:
    mcp.tool(get_knowledge_base, annotations=READ_ONLY)
    mcp.tool(create_knowledge_base_draft, annotations=CREATES)
    mcp.tool(add_documents, annotations=CREATES)
    mcp.tool(import_okf_bundle, annotations=CREATES)
    mcp.tool(publish_knowledge_base_draft, annotations=CHANGES)
    mcp.tool(discard_knowledge_base_draft, annotations=DESTRUCTIVE)
    mcp.tool(read_knowledge_base_file, annotations=READ_ONLY)
    mcp.tool(update_knowledge_base, annotations=CHANGES)
    mcp.tool(delete_knowledge_bases, annotations=DESTRUCTIVE)

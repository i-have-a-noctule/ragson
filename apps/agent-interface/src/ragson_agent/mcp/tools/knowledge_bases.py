import mimetypes
from http import HTTPStatus
from pathlib import Path
from typing import Annotated
from urllib.parse import quote

from fastmcp import Context, FastMCP
from pydantic import Field, JsonValue

from ragson_agent.errors import RagsonApiError
from ragson_agent.mcp.annotations import CHANGES, CREATES, READ_ONLY
from ragson_agent.mcp.errors import UnknownKnowledgeBaseError
from ragson_agent.mcp.payloads import items_of, segment
from ragson_agent.mcp.schemas.common import ApiPayload
from ragson_agent.mcp.schemas.knowledge_bases import (
    AddedDocuments,
    DraftAction,
    DraftState,
    DraftView,
    FileContent,
    FileContentView,
    FileRow,
    IndexRow,
    KnowledgeBaseDetail,
    KnowledgeBaseListing,
    KnowledgeBaseRow,
    NewDocuments,
    OkfBundle,
    UploadSource,
)
from ragson_agent.mcp.services import AgentServices, services_of
from ragson_agent.mcp.tool_errors import api_errors_to_tool_errors
from ragson_agent.schemas import UploadFile

LISTED_FILES = 50
FILE_CONTENT_CHARACTERS = 20_000
DEFAULT_CONTENT_TYPE = "application/octet-stream"
ACTIVE_DRAFT_STATUSES = frozenset({"pending", "converting", "composing", "validating"})

KnowledgeBaseId = Annotated[str, Field(min_length=1, description="The knowledge base id.")]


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


async def upload_documents(
    knowledge_base_id: KnowledgeBaseId, source: UploadSource, ctx: Context
) -> DraftState:
    """Upload inbox files as a knowledge base draft. Returns the draft at once.

    source.kind new starts a knowledge base, add adds files to an uploaded one, and okf_bundle
    imports an OKF bundle folder. Call get_knowledge_base until the draft status is ready, give
    the user review_url, then call finish_draft.
    """
    services = services_of(ctx)
    path = _knowledge_base_path(knowledge_base_id)
    with api_errors_to_tool_errors():
        if isinstance(source, OkfBundle):
            draft = await _import_bundle(services, path, source)
        else:
            uploads = _uploads_of(services, source.inbox_paths, field_name="files")
            draft = await services.api.upload(
                f"{path}/draft", files=uploads, form=_draft_form(source)
            )
    return _draft_state(services, DraftView.model_validate(draft))


async def finish_draft(
    knowledge_base_id: KnowledgeBaseId, action: DraftAction, ctx: Context
) -> DraftState | ApiPayload:
    """Publish a ready draft, or discard a draft and its uploaded files.

    Discard keeps the published knowledge base. After publish, build an index with build_index.
    """
    services = services_of(ctx)
    path = f"{_knowledge_base_path(knowledge_base_id)}/draft"
    with api_errors_to_tool_errors():
        if action == "discard":
            await services.api.delete(path)
            return ApiPayload(result={"discarded": knowledge_base_id})
        draft = await services.api.post(f"{path}/publish")
    return _draft_state(services, DraftView.model_validate(draft))


def _draft_form(source: NewDocuments | AddedDocuments) -> dict[str, str]:
    if isinstance(source, AddedDocuments):
        return {}
    form: dict[str, str] = {}
    if source.title:
        form["title"] = source.title
    if source.composer:
        form["composer"] = source.composer
    if source.language_model:
        form["llm_connection_id"] = source.language_model.connection_id
        form["llm_model"] = source.language_model.model
    return form


async def _import_bundle(services: AgentServices, path: str, bundle: OkfBundle) -> JsonValue:
    folder = services.inbox.resolve_folder(bundle.inbox_folder)
    bundle_files = services.inbox.files_under(bundle.inbox_folder)
    form: dict[str, str | list[str]] = {
        "relative_paths": [file.relative_to(folder).as_posix() for file in bundle_files]
    }
    if bundle.title:
        form["title"] = bundle.title
    return await services.api.upload(
        f"{path}/draft/import",
        files=[_upload_of(file, "files") for file in bundle_files],
        form=form,
    )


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
        return "Give the user review_url. When they agree, call finish_draft with publish."
    if draft.status == "published":
        chunking_url = services.urls.knowledge_base_chunking(draft.knowledge_base_id)
        return (
            "Published. Call get_catalog for the index options, then build_index. The user can "
            f"also choose the chunking at {chunking_url}"
        )
    if draft.status == "failed":
        return (
            f"The draft failed: {draft.error}. Fix the files, call finish_draft with discard, "
            "then upload again."
        )
    return "Call get_knowledge_base again."


def register_knowledge_base_tools(mcp: FastMCP) -> None:
    mcp.tool(get_knowledge_base, annotations=READ_ONLY)
    mcp.tool(upload_documents, annotations=CREATES)
    mcp.tool(finish_draft, annotations=CHANGES)
    mcp.tool(read_knowledge_base_file, annotations=READ_ONLY)

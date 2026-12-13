from collections.abc import Generator
from contextlib import contextmanager

from fastapi import APIRouter, Depends, HTTPException, status

from ragson_server.api.batch_deletion import BatchDeletion
from ragson_server.api.prompts.dependencies import get_prompt_library
from ragson_server.api.prompts.schemas import PromptBatchDeleteRequest
from ragson_server.api.schemas import BatchDeleteResult
from ragson_server.application.prompts.errors import (
    BuiltInPromptReadOnlyError,
    PromptNameTakenError,
    PromptNotFoundError,
)
from ragson_server.application.prompts.schemas import (
    PromptDetail,
    PromptEntry,
    PromptList,
    PromptWrite,
)
from ragson_server.application.prompts.service import PromptLibraryService
from ragson_server.logging_config import get_logger

router = APIRouter(prefix="/prompts", tags=["prompts"])
logger = get_logger(__name__)

CONFLICT_ERRORS = (PromptNameTakenError, BuiltInPromptReadOnlyError)


@contextmanager
def prompt_errors_to_http() -> Generator[None, None, None]:
    try:
        yield
    except PromptNotFoundError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except CONFLICT_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error


@router.get("", response_model=PromptList)
async def list_prompts(library: PromptLibraryService = Depends(get_prompt_library)) -> PromptList:
    return await library.list()


@router.post("", status_code=status.HTTP_201_CREATED, response_model=PromptEntry)
async def create_prompt(
    write: PromptWrite, library: PromptLibraryService = Depends(get_prompt_library)
) -> PromptEntry:
    with prompt_errors_to_http():
        created = await library.create(write)
    logger.info("prompt_created", prompt_id=created.prompt_id)
    return created


@router.post("/batch-delete", response_model=BatchDeleteResult)
async def batch_delete_prompts(
    request: PromptBatchDeleteRequest,
    library: PromptLibraryService = Depends(get_prompt_library),
) -> BatchDeleteResult:
    batch = BatchDeletion()
    for prompt_id in request.prompt_ids:
        with batch.deleting(prompt_id), prompt_errors_to_http():
            await library.delete(prompt_id)
    result = batch.result()
    logger.info(
        "prompts_batch_deleted",
        deleted=result.deleted,
        failed=[failure.id for failure in result.failures],
    )
    return result


@router.get("/{prompt_id}", response_model=PromptDetail)
async def get_prompt(
    prompt_id: str, library: PromptLibraryService = Depends(get_prompt_library)
) -> PromptDetail:
    with prompt_errors_to_http():
        return await library.detail(prompt_id)


@router.put("/{prompt_id}", response_model=PromptEntry)
async def update_prompt(
    prompt_id: str,
    write: PromptWrite,
    library: PromptLibraryService = Depends(get_prompt_library),
) -> PromptEntry:
    with prompt_errors_to_http():
        updated = await library.update(prompt_id, write)
    logger.info("prompt_updated", prompt_id=prompt_id)
    return updated


@router.delete("/{prompt_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_prompt(
    prompt_id: str, library: PromptLibraryService = Depends(get_prompt_library)
) -> None:
    with prompt_errors_to_http():
        await library.delete(prompt_id)
    logger.info("prompt_deleted", prompt_id=prompt_id)

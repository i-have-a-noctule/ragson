from collections.abc import Generator
from contextlib import contextmanager

from fastapi import APIRouter, Depends, HTTPException, status

from ragson_sdk.evaluation.errors import CustomEvaluatorError
from ragson_server.api.batch_deletion import BatchDeletion
from ragson_server.api.dependencies import UPSTREAM_PROVIDER_ERRORS
from ragson_server.api.evaluators.dependencies import get_evaluator_library, get_evaluator_trial
from ragson_server.api.evaluators.schemas import EvaluatorBatchDeleteRequest
from ragson_server.api.experiments.dependencies import experiment_errors_to_http
from ragson_server.api.schemas import BatchDeleteResult
from ragson_server.application.evaluators.errors import (
    BuiltInEvaluatorReadOnlyError,
    EvaluatorNameTakenError,
    EvaluatorNotFoundError,
    EvaluatorTrialNeedsDecisionModelError,
    TrialAnswerMissingError,
)
from ragson_server.application.evaluators.schemas import (
    EvaluatorEntry,
    EvaluatorList,
    EvaluatorTrial,
    EvaluatorTrialRequest,
    EvaluatorWrite,
)
from ragson_server.application.evaluators.service import EvaluatorLibraryService
from ragson_server.application.evaluators.trial import EvaluatorTrialService
from ragson_server.logging_config import get_logger

router = APIRouter(prefix="/evaluators", tags=["evaluators"])
logger = get_logger(__name__)

CONFLICT_ERRORS = (EvaluatorNameTakenError, BuiltInEvaluatorReadOnlyError)
TRIAL_UNPROCESSABLE_ERRORS = (EvaluatorTrialNeedsDecisionModelError, TrialAnswerMissingError)


@contextmanager
def evaluator_errors_to_http() -> Generator[None, None, None]:
    try:
        yield
    except EvaluatorNotFoundError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except CONFLICT_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error


@contextmanager
def trial_errors_to_http() -> Generator[None, None, None]:
    try:
        yield
    except TRIAL_UNPROCESSABLE_ERRORS as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error
    except (CustomEvaluatorError, *UPSTREAM_PROVIDER_ERRORS) as error:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(error)) from error


@router.get("", response_model=EvaluatorList)
async def list_evaluators(
    library: EvaluatorLibraryService = Depends(get_evaluator_library),
) -> EvaluatorList:
    return await library.list()


@router.post("", status_code=status.HTTP_201_CREATED, response_model=EvaluatorEntry)
async def create_evaluator(
    write: EvaluatorWrite, library: EvaluatorLibraryService = Depends(get_evaluator_library)
) -> EvaluatorEntry:
    with evaluator_errors_to_http():
        created = await library.create(write)
    logger.info("evaluator_created", evaluator_id=created.evaluator_id)
    return created


@router.post("/batch-delete", response_model=BatchDeleteResult)
async def batch_delete_evaluators(
    request: EvaluatorBatchDeleteRequest,
    library: EvaluatorLibraryService = Depends(get_evaluator_library),
) -> BatchDeleteResult:
    batch = BatchDeletion()
    for evaluator_id in request.evaluator_ids:
        with batch.deleting(evaluator_id), evaluator_errors_to_http():
            await library.delete(evaluator_id)
    result = batch.result()
    logger.info(
        "evaluators_batch_deleted",
        deleted=result.deleted,
        failed=[failure.id for failure in result.failures],
    )
    return result


@router.post("/trial", response_model=EvaluatorTrial)
async def try_evaluator(
    request: EvaluatorTrialRequest, trial: EvaluatorTrialService = Depends(get_evaluator_trial)
) -> EvaluatorTrial:
    with trial_errors_to_http(), experiment_errors_to_http():
        return await trial.trial(request)


@router.get("/{evaluator_id}", response_model=EvaluatorEntry)
async def get_evaluator(
    evaluator_id: str, library: EvaluatorLibraryService = Depends(get_evaluator_library)
) -> EvaluatorEntry:
    with evaluator_errors_to_http():
        return await library.detail(evaluator_id)


@router.put("/{evaluator_id}", response_model=EvaluatorEntry)
async def update_evaluator(
    evaluator_id: str,
    write: EvaluatorWrite,
    library: EvaluatorLibraryService = Depends(get_evaluator_library),
) -> EvaluatorEntry:
    with evaluator_errors_to_http():
        updated = await library.update(evaluator_id, write)
    logger.info("evaluator_updated", evaluator_id=evaluator_id)
    return updated


@router.delete("/{evaluator_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_evaluator(
    evaluator_id: str, library: EvaluatorLibraryService = Depends(get_evaluator_library)
) -> None:
    with evaluator_errors_to_http():
        await library.delete(evaluator_id)
    logger.info("evaluator_deleted", evaluator_id=evaluator_id)

from fastapi import APIRouter, Depends, HTTPException, Query, status

from rag_server.application.execution.errors import UnreadableExecutionRecordError
from rag_server.application.execution.execution_history import load_execution
from rag_server.application.execution.schemas import ExecutionRecord
from rag_server.composition import get_execution_history
from rag_server.infrastructure.app_database.base import ExecutionHistoryStore
from rag_server.infrastructure.app_database.errors import (
    AppDatabaseOperationError,
    UnknownExecutionError,
)
from rag_server.infrastructure.app_database.schemas import (
    MAXIMUM_HISTORY_PAGE_SIZE,
    ExecutionKind,
    ExecutionSummary,
    ExecutionSummaryQuery,
)

router = APIRouter(prefix="/history", tags=["history"])

DEFAULT_HISTORY_PAGE_SIZE = 50


@router.get("", response_model=list[ExecutionSummary])
def list_executions(
    limit: int = Query(default=DEFAULT_HISTORY_PAGE_SIZE, ge=1, le=MAXIMUM_HISTORY_PAGE_SIZE),
    kind: ExecutionKind | None = None,
    history: ExecutionHistoryStore = Depends(get_execution_history),
) -> list[ExecutionSummary]:
    try:
        return list(history.list_summaries(ExecutionSummaryQuery(limit=limit, kind=kind)))
    except AppDatabaseOperationError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error


@router.get("/{execution_id}", response_model=ExecutionRecord)
def get_execution(
    execution_id: str, history: ExecutionHistoryStore = Depends(get_execution_history)
) -> ExecutionRecord:
    try:
        return load_execution(history, execution_id)
    except UnknownExecutionError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except UnreadableExecutionRecordError as error:
        raise HTTPException(status_code=status.HTTP_410_GONE, detail=str(error)) from error
    except AppDatabaseOperationError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error

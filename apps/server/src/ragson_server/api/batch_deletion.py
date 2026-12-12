from collections.abc import Iterator
from contextlib import contextmanager

from fastapi import HTTPException, status

from ragson_server.api.schemas import BatchDeleteFailure, BatchDeleteResult


# Each item runs through its single endpoint's HTTP error translation, so a failure carries the
# detail that endpoint would return. Server errors still abort the whole batch.
class BatchDeletion:
    def __init__(self) -> None:
        self._deleted: list[str] = []
        self._failures: list[BatchDeleteFailure] = []

    @contextmanager
    def deleting(self, record_id: str) -> Iterator[None]:
        try:
            yield
        except HTTPException as error:
            if error.status_code >= status.HTTP_500_INTERNAL_SERVER_ERROR:
                raise
            self._failures.append(BatchDeleteFailure(id=record_id, detail=str(error.detail)))
        else:
            self._deleted.append(record_id)

    def result(self) -> BatchDeleteResult:
        return BatchDeleteResult(deleted=self._deleted, failures=self._failures)

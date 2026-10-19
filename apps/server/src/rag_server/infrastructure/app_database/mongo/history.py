from collections.abc import Iterator, Mapping, Sequence

from pymongo import DESCENDING
from pymongo.collection import Collection
from pymongo.errors import PyMongoError
from typing_extensions import override

from rag_sdk.core.schemas import JsonObject
from rag_server.infrastructure.app_database.base import ExecutionHistoryStore
from rag_server.infrastructure.app_database.schemas import (
    ExecutionSummary,
    ExecutionSummaryQuery,
    StoredExecution,
)

MongoDocument = JsonObject

DOCUMENT_ID_FIELD = "_id"
PAYLOAD_FIELD = "payload"
CREATED_AT_FIELD = "created_at"
KIND_FIELD = "kind"
SUMMARY_PROJECTION = {PAYLOAD_FIELD: 0}


def _summary_from_document(document: Mapping[str, object]) -> ExecutionSummary:
    summary_fields = {
        field_name: field_value
        for field_name, field_value in document.items()
        if field_name not in {DOCUMENT_ID_FIELD, PAYLOAD_FIELD}
    }
    return ExecutionSummary.model_validate(summary_fields)


def _stored_execution_from_document(document: Mapping[str, object]) -> StoredExecution:
    return StoredExecution(
        summary=_summary_from_document(document), payload_json=str(document[PAYLOAD_FIELD])
    )


class MongoExecutionHistoryStore(ExecutionHistoryStore):
    vendor_errors = (PyMongoError,)

    def __init__(self, *, collection: Collection[MongoDocument]) -> None:
        self._collection = collection
        collection.create_index([(CREATED_AT_FIELD, DESCENDING)])

    @override
    def _save(self, execution: StoredExecution) -> None:
        summary = execution.summary
        document: MongoDocument = {
            DOCUMENT_ID_FIELD: summary.execution_id,
            **summary.model_dump(mode="json"),
            PAYLOAD_FIELD: execution.payload_json,
        }
        self._collection.replace_one(
            {DOCUMENT_ID_FIELD: summary.execution_id}, document, upsert=True
        )

    @override
    def _list_summaries(self, query: ExecutionSummaryQuery) -> Sequence[ExecutionSummary]:
        kind_filter: MongoDocument = {KIND_FIELD: query.kind} if query.kind else {}
        documents = (
            self._collection.find(kind_filter, projection=SUMMARY_PROJECTION)
            .sort(CREATED_AT_FIELD, DESCENDING)
            .limit(query.limit)
        )
        return [_summary_from_document(document) for document in documents]

    @override
    def _get(self, execution_id: str) -> StoredExecution | None:
        document = self._collection.find_one({DOCUMENT_ID_FIELD: execution_id})
        return None if document is None else _stored_execution_from_document(document)

    @override
    def _iter_all(self) -> Iterator[StoredExecution]:
        for document in self._collection.find({}):
            yield _stored_execution_from_document(document)

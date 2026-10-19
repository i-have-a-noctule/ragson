from collections.abc import Iterator, Mapping, Sequence

from pymongo import DESCENDING
from pymongo.collection import Collection
from pymongo.errors import PyMongoError
from typing_extensions import override

from rag_server.infrastructure.app_database.base import ExperimentStore
from rag_server.infrastructure.app_database.mongo.history import MongoDocument
from rag_server.infrastructure.app_database.schemas import (
    ExperimentSummary,
    StoredExperiment,
)

DOCUMENT_ID_FIELD = "_id"
PAYLOAD_FIELD = "payload"
CREATED_AT_FIELD = "created_at"
SUMMARY_PROJECTION = {PAYLOAD_FIELD: 0}


def _summary_from_document(document: Mapping[str, object]) -> ExperimentSummary:
    summary_fields = {
        field_name: field_value
        for field_name, field_value in document.items()
        if field_name not in {DOCUMENT_ID_FIELD, PAYLOAD_FIELD}
    }
    return ExperimentSummary.model_validate(summary_fields)


def _stored_experiment_from_document(document: Mapping[str, object]) -> StoredExperiment:
    return StoredExperiment(
        summary=_summary_from_document(document), payload_json=str(document[PAYLOAD_FIELD])
    )


class MongoExperimentStore(ExperimentStore):
    vendor_errors = (PyMongoError,)

    def __init__(self, *, collection: Collection[MongoDocument]) -> None:
        self._collection = collection
        collection.create_index([(CREATED_AT_FIELD, DESCENDING)])

    @override
    def _save(self, experiment: StoredExperiment) -> None:
        summary = experiment.summary
        document: MongoDocument = {
            DOCUMENT_ID_FIELD: summary.experiment_id,
            **summary.model_dump(mode="json"),
            PAYLOAD_FIELD: experiment.payload_json,
        }
        self._collection.replace_one(
            {DOCUMENT_ID_FIELD: summary.experiment_id}, document, upsert=True
        )

    @override
    def _list_summaries(self, limit: int) -> Sequence[ExperimentSummary]:
        documents = (
            self._collection.find({}, projection=SUMMARY_PROJECTION)
            .sort(CREATED_AT_FIELD, DESCENDING)
            .limit(limit)
        )
        return [_summary_from_document(document) for document in documents]

    @override
    def _get(self, experiment_id: str) -> StoredExperiment | None:
        document = self._collection.find_one({DOCUMENT_ID_FIELD: experiment_id})
        return None if document is None else _stored_experiment_from_document(document)

    @override
    def _iter_all(self) -> Iterator[StoredExperiment]:
        for document in self._collection.find({}):
            yield _stored_experiment_from_document(document)

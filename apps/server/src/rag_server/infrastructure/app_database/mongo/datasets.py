from collections.abc import Iterator, Mapping, Sequence

from pymongo.collection import Collection
from pymongo.errors import PyMongoError
from typing_extensions import override

from rag_sdk.evaluation.schemas import EvaluationDataset
from rag_server.infrastructure.app_database.base import EvaluationDatasetStore
from rag_server.infrastructure.app_database.mongo.history import MongoDocument

DOCUMENT_ID_FIELD = "_id"


def _dataset_from_document(document: Mapping[str, object]) -> EvaluationDataset:
    dataset_fields = {
        field_name: field_value
        for field_name, field_value in document.items()
        if field_name != DOCUMENT_ID_FIELD
    }
    return EvaluationDataset.model_validate(dataset_fields)


class MongoEvaluationDatasetStore(EvaluationDatasetStore):
    vendor_errors = (PyMongoError,)

    def __init__(self, *, collection: Collection[MongoDocument]) -> None:
        self._collection = collection

    @override
    def _get(self, dataset_id: str) -> EvaluationDataset | None:
        document = self._collection.find_one({DOCUMENT_ID_FIELD: dataset_id})
        return None if document is None else _dataset_from_document(document)

    @override
    def _save(self, dataset: EvaluationDataset) -> None:
        document: MongoDocument = {
            DOCUMENT_ID_FIELD: dataset.dataset_id,
            **dataset.model_dump(mode="json"),
        }
        self._collection.replace_one({DOCUMENT_ID_FIELD: dataset.dataset_id}, document, upsert=True)

    @override
    def _list_ids(self) -> Sequence[str]:
        return [str(dataset_id) for dataset_id in self._collection.distinct(DOCUMENT_ID_FIELD)]

    @override
    def _iter_all(self) -> Iterator[EvaluationDataset]:
        for document in self._collection.find({}):
            yield _dataset_from_document(document)

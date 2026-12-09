from collections.abc import Sequence
from typing import override

from pymongo.collection import Collection
from pymongo.errors import PyMongoError

from rag_sdk.ingestion.schemas import EmbeddingBatchCheckpoint
from rag_server.infrastructure.app_database.base import IndexBuildResumeStore
from rag_server.infrastructure.app_database.mongo.documents import MongoDocument
from rag_server.infrastructure.app_database.schemas import PendingIndexBuild

DOCUMENT_ID_FIELD = "_id"
PAYLOAD_FIELD = "payload"


def _pending_build_id(knowledge_base_id: str, embedding_model: str, index_id: str) -> MongoDocument:
    return {
        "knowledge_base_id": knowledge_base_id,
        "embedding_model": embedding_model,
        "index_id": index_id,
    }


class MongoIndexBuildResumeStore(IndexBuildResumeStore):
    vendor_errors = (PyMongoError,)

    def __init__(
        self,
        *,
        pending_builds: Collection[MongoDocument],
        checkpoints: Collection[MongoDocument],
    ) -> None:
        self._pending_builds = pending_builds
        self._checkpoints = checkpoints

    @override
    def _save_pending(self, build: PendingIndexBuild) -> None:
        document_id = _pending_build_id(
            build.knowledge_base_id, build.embedding_model, build.index_id
        )
        self._pending_builds.replace_one(
            {DOCUMENT_ID_FIELD: document_id},
            {DOCUMENT_ID_FIELD: document_id, PAYLOAD_FIELD: build.model_dump_json()},
            upsert=True,
        )

    @override
    def _delete_pending(self, knowledge_base_id: str, embedding_model: str, index_id: str) -> None:
        self._pending_builds.delete_one(
            {DOCUMENT_ID_FIELD: _pending_build_id(knowledge_base_id, embedding_model, index_id)}
        )

    @override
    def _list_pending(self) -> Sequence[PendingIndexBuild]:
        return [
            PendingIndexBuild.model_validate_json(str(document[PAYLOAD_FIELD]))
            for document in self._pending_builds.find({})
        ]

    @override
    def _load_checkpoint(self, collection: str) -> EmbeddingBatchCheckpoint | None:
        document = self._checkpoints.find_one({DOCUMENT_ID_FIELD: collection})
        if document is None:
            return None
        return EmbeddingBatchCheckpoint.model_validate_json(str(document[PAYLOAD_FIELD]))

    @override
    def _save_checkpoint(self, checkpoint: EmbeddingBatchCheckpoint) -> None:
        self._checkpoints.replace_one(
            {DOCUMENT_ID_FIELD: checkpoint.collection},
            {DOCUMENT_ID_FIELD: checkpoint.collection, PAYLOAD_FIELD: checkpoint.model_dump_json()},
            upsert=True,
        )

    @override
    def _clear_checkpoint(self, collection: str) -> None:
        self._checkpoints.delete_one({DOCUMENT_ID_FIELD: collection})

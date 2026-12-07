from collections.abc import Iterator, Mapping, Sequence
from datetime import datetime
from typing import override

from pymongo import ASCENDING
from pymongo.collection import Collection
from pymongo.errors import PyMongoError

from rag_server.infrastructure.app_database.base import TestsetStore
from rag_server.infrastructure.app_database.mongo.documents import MongoDocument
from rag_server.infrastructure.app_database.schemas import (
    Testset,
    TestsetCase,
    TestsetSummary,
    TestsetSummaryQuery,
)

DOCUMENT_ID_FIELD = "_id"
TESTSET_ID_FIELD = "testset_id"
NAME_FIELD = "name"
DESCRIPTION_FIELD = "description"
SOURCE_FIELD = "source"
KNOWLEDGE_BASE_IDS_FIELD = "knowledge_base_ids"
CASES_FIELD = "cases"
CASE_ID_FIELD = "case_id"
CASE_COUNT_FIELD = "case_count"
CREATED_AT_FIELD = "created_at"
UPDATED_AT_FIELD = "updated_at"
CASE_ID_PATH = f"{CASES_FIELD}.{CASE_ID_FIELD}"
MATCHED_CASE_PATH = f"{CASES_FIELD}.$"
INCLUDED_IN_PROJECTION = 1
SUMMARY_PROJECTION: MongoDocument = {
    TESTSET_ID_FIELD: INCLUDED_IN_PROJECTION,
    NAME_FIELD: INCLUDED_IN_PROJECTION,
    DESCRIPTION_FIELD: INCLUDED_IN_PROJECTION,
    SOURCE_FIELD: INCLUDED_IN_PROJECTION,
    KNOWLEDGE_BASE_IDS_FIELD: INCLUDED_IN_PROJECTION,
    CREATED_AT_FIELD: INCLUDED_IN_PROJECTION,
    UPDATED_AT_FIELD: INCLUDED_IN_PROJECTION,
    CASE_COUNT_FIELD: {"$size": f"${CASES_FIELD}"},
}


def fields_without_document_id(document: Mapping[str, object]) -> dict[str, object]:
    return {
        field_name: field_value
        for field_name, field_value in document.items()
        if field_name != DOCUMENT_ID_FIELD
    }


def testset_document(testset: Testset) -> MongoDocument:
    return testset.model_dump(mode="json")


class MongoTestsetStore(TestsetStore):
    vendor_errors = (PyMongoError,)

    def __init__(self, *, collection: Collection[MongoDocument]) -> None:
        self._collection = collection
        collection.create_index([(KNOWLEDGE_BASE_IDS_FIELD, ASCENDING)])
        collection.create_index([(NAME_FIELD, ASCENDING)])

    @override
    def _save(self, testset: Testset) -> None:
        self._collection.replace_one(
            {DOCUMENT_ID_FIELD: testset.testset_id},
            {DOCUMENT_ID_FIELD: testset.testset_id, **testset_document(testset)},
            upsert=True,
        )

    @override
    def _get(self, testset_id: str) -> Testset | None:
        document = self._collection.find_one({DOCUMENT_ID_FIELD: testset_id})
        if document is None:
            return None
        return Testset.model_validate(fields_without_document_id(document))

    @override
    def _contains(self, testset_id: str) -> bool:
        return self._collection.count_documents({DOCUMENT_ID_FIELD: testset_id}, limit=1) > 0

    @override
    def _list_summaries(self, query: TestsetSummaryQuery) -> Sequence[TestsetSummary]:
        knowledge_base_filter: MongoDocument = (
            {}
            if query.knowledge_base_id is None
            else {KNOWLEDGE_BASE_IDS_FIELD: query.knowledge_base_id}
        )
        documents = (
            self._collection.find(knowledge_base_filter, projection=SUMMARY_PROJECTION)
            .sort([(NAME_FIELD, ASCENDING), (DOCUMENT_ID_FIELD, ASCENDING)])
            .limit(query.limit)
        )
        return [
            TestsetSummary.model_validate(fields_without_document_id(document))
            for document in documents
        ]

    @override
    def _delete(self, testset_id: str) -> bool:
        return self._collection.delete_one({DOCUMENT_ID_FIELD: testset_id}).deleted_count > 0

    @override
    def _update_details(
        self, testset_id: str, *, name: str, description: str, updated_at: datetime
    ) -> bool:
        updated = self._collection.update_one(
            {DOCUMENT_ID_FIELD: testset_id},
            {
                "$set": {
                    NAME_FIELD: name,
                    DESCRIPTION_FIELD: description,
                    UPDATED_AT_FIELD: updated_at.isoformat(),
                }
            },
        )
        return updated.matched_count > 0

    @override
    def _assign_knowledge_bases(
        self, testset_id: str, knowledge_base_ids: tuple[str, ...], *, updated_at: datetime
    ) -> bool:
        assigned = self._collection.update_one(
            {DOCUMENT_ID_FIELD: testset_id},
            {
                "$set": {
                    KNOWLEDGE_BASE_IDS_FIELD: list(knowledge_base_ids),
                    UPDATED_AT_FIELD: updated_at.isoformat(),
                }
            },
        )
        return assigned.matched_count > 0

    @override
    def _save_case(self, testset_id: str, case: TestsetCase, *, updated_at: datetime) -> bool:
        case_document = case.model_dump(mode="json")
        updated_at_value = updated_at.isoformat()
        replaced = self._collection.update_one(
            {DOCUMENT_ID_FIELD: testset_id, CASE_ID_PATH: case.case_id},
            {"$set": {MATCHED_CASE_PATH: case_document, UPDATED_AT_FIELD: updated_at_value}},
        )
        if replaced.matched_count:
            return True
        appended = self._collection.update_one(
            {DOCUMENT_ID_FIELD: testset_id},
            {"$push": {CASES_FIELD: case_document}, "$set": {UPDATED_AT_FIELD: updated_at_value}},
        )
        return appended.matched_count > 0

    @override
    def _delete_case(self, testset_id: str, case_id: str, *, updated_at: datetime) -> bool:
        removed = self._collection.update_one(
            {DOCUMENT_ID_FIELD: testset_id, CASE_ID_PATH: case_id},
            {
                "$pull": {CASES_FIELD: {CASE_ID_FIELD: case_id}},
                "$set": {UPDATED_AT_FIELD: updated_at.isoformat()},
            },
        )
        return removed.matched_count > 0

    @override
    def _iter_all(self) -> Iterator[Testset]:
        for document in self._collection.find({}):
            yield Testset.model_validate(fields_without_document_id(document))

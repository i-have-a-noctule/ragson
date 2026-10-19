from collections.abc import Iterator, Sequence
from datetime import UTC, datetime

from sqlalchemy import Engine, select
from sqlalchemy.exc import SQLAlchemyError
from typing_extensions import override

from rag_sdk.core.schemas import JsonObject
from rag_sdk.evaluation.schemas import EvaluationDataset
from rag_server.infrastructure.app_database.base import EvaluationDatasetStore
from rag_server.infrastructure.app_database.sql.tables import EVALUATION_DATASETS
from rag_server.infrastructure.app_database.sql.upsert import upsert_rows

ITERATION_BATCH_SIZE = 100


class SqlEvaluationDatasetStore(EvaluationDatasetStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: Engine) -> None:
        self._engine = engine

    @override
    def _get(self, dataset_id: str) -> EvaluationDataset | None:
        statement = select(EVALUATION_DATASETS.c.payload).where(
            EVALUATION_DATASETS.c.dataset_id == dataset_id
        )
        with self._engine.connect() as connection:
            payload = connection.execute(statement).scalar_one_or_none()
        return None if payload is None else EvaluationDataset.model_validate_json(payload)

    @override
    def _save(self, dataset: EvaluationDataset) -> None:
        dataset_row: JsonObject = {
            "dataset_id": dataset.dataset_id,
            "knowledge_base_id": dataset.knowledge_base_id,
            "payload": dataset.model_dump_json(),
            "updated_at": datetime.now(UTC).isoformat(),
        }
        with self._engine.begin() as connection:
            upsert_rows(connection, EVALUATION_DATASETS, [dataset_row])

    @override
    def _list_ids(self) -> Sequence[str]:
        with self._engine.connect() as connection:
            return list(connection.execute(select(EVALUATION_DATASETS.c.dataset_id)).scalars())

    @override
    def _iter_all(self) -> Iterator[EvaluationDataset]:
        statement = select(EVALUATION_DATASETS.c.payload).execution_options(
            yield_per=ITERATION_BATCH_SIZE
        )
        with self._engine.connect() as connection:
            for payload in connection.execute(statement).scalars():
                yield EvaluationDataset.model_validate_json(payload)

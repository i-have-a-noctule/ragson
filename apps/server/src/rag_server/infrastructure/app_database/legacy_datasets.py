from datetime import datetime

from rag_server.infrastructure.app_database.schemas import (
    Dataset,
    DatasetSource,
    LegacyEvaluationDataset,
)

LEGACY_DATASET_SOURCE: DatasetSource = "seed"


def dataset_from_legacy(legacy: LegacyEvaluationDataset, *, recorded_at: datetime) -> Dataset:
    return Dataset(
        dataset_id=legacy.dataset_id,
        name=legacy.dataset_id,
        source=LEGACY_DATASET_SOURCE,
        knowledge_base_ids=(legacy.knowledge_base_id,),
        cases=legacy.cases,
        created_at=recorded_at,
        updated_at=recorded_at,
    )

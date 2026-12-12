from datetime import datetime

from ragson_server.infrastructure.app_database.schemas import (
    LegacyEvaluationDataset,
    Testset,
    TestsetSource,
)

LEGACY_TESTSET_SOURCE: TestsetSource = "seed"


def testset_from_legacy(legacy: LegacyEvaluationDataset, *, recorded_at: datetime) -> Testset:
    return Testset(
        testset_id=legacy.testset_id,
        name=legacy.testset_id,
        source=LEGACY_TESTSET_SOURCE,
        knowledge_base_ids=(legacy.knowledge_base_id,),
        cases=legacy.cases,
        created_at=recorded_at,
        updated_at=recorded_at,
    )

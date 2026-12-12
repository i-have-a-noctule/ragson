from ragson_sdk.core.schemas import FrozenModel
from ragson_server.api.schemas import BatchDeleteIds


class EvaluatorBatchDeleteRequest(FrozenModel):
    evaluator_ids: BatchDeleteIds

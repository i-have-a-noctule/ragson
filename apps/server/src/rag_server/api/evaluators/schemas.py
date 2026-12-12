from rag_sdk.core.schemas import FrozenModel
from rag_server.api.schemas import BatchDeleteIds


class EvaluatorBatchDeleteRequest(FrozenModel):
    evaluator_ids: BatchDeleteIds

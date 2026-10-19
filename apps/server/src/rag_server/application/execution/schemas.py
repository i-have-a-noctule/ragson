from rag_sdk.core.schemas import FrozenModel
from rag_sdk.evaluation.schemas import AnswerEvaluation
from rag_sdk.strategies.schemas import RAGResult
from rag_server.application.jobs.schemas import BatchJobSnapshot, EvaluationJob
from rag_server.infrastructure.app_database.schemas import ExecutionSummary


class SingleExecution(FrozenModel):
    result: RAGResult
    evaluation: AnswerEvaluation | None = None


class ExecutionRecord(FrozenModel):
    summary: ExecutionSummary
    batch: BatchJobSnapshot | None = None
    evaluation: EvaluationJob | None = None
    single: SingleExecution | None = None

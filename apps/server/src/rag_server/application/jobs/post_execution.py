from rag_sdk.core.errors import RagSdkError
from rag_sdk.evaluation.evaluators.answer_evaluator import AnswerEvaluator
from rag_sdk.evaluation.schemas import AnswerEvaluation, AnswerEvaluationRequest
from rag_sdk.strategies.schemas import RAGResult
from rag_server.application.execution.execution_history import record_single
from rag_server.infrastructure.app_database.base import ExecutionHistoryStore
from rag_server.infrastructure.app_database.errors import AppDatabaseError
from rag_server.logging_config import get_logger

logger = get_logger(__name__)


def _evaluated_and_scored(result: RAGResult, evaluator: AnswerEvaluator) -> AnswerEvaluation | None:
    try:
        evaluation = evaluator.evaluate(AnswerEvaluationRequest(result=result))
        evaluator.record_scores(evaluation, trace_id=result.trace_id)
    except RagSdkError:
        logger.exception(
            "background_evaluation_failed", strategy=result.strategy, trace_id=result.trace_id
        )
        return None
    return evaluation


def score_and_record_single_execution(
    result: RAGResult, evaluator: AnswerEvaluator, history: ExecutionHistoryStore
) -> None:
    evaluation = _evaluated_and_scored(result, evaluator)
    try:
        record_single(history, result, evaluation)
    except AppDatabaseError:
        logger.exception("single_execution_not_recorded", trace_id=result.trace_id)

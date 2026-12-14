from ragson_sdk.core.errors import RagSdkError
from ragson_sdk.evaluation.evaluators.answer_evaluator import AnswerEvaluator
from ragson_sdk.evaluation.schemas import AnswerEvaluationRequest
from ragson_sdk.strategies.schemas import RAGResult
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)


async def score_single_execution(result: RAGResult, evaluator: AnswerEvaluator) -> None:
    try:
        evaluation = await evaluator.evaluate(AnswerEvaluationRequest(result=result))
        evaluator.record_scores(evaluation, trace_id=result.trace_id)
    except RagSdkError:
        logger.exception(
            "background_evaluation_failed", strategy=result.strategy, trace_id=result.trace_id
        )

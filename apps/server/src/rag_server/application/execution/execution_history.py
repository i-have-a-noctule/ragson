from collections.abc import Sequence
from datetime import UTC, datetime
from uuid import uuid4

from pydantic import ValidationError

from rag_sdk.evaluation.schemas import AnswerEvaluation
from rag_sdk.strategies.schemas import RAGResult
from rag_server.application.execution.errors import UnreadableExecutionRecordError
from rag_server.application.execution.schemas import ExecutionRecord, SingleExecution
from rag_server.application.jobs.schemas import (
    BatchJob,
    BatchJobSnapshot,
    EvaluationJob,
    StrategyRun,
)
from rag_server.infrastructure.app_database.base import ExecutionHistoryStore
from rag_server.infrastructure.app_database.schemas import ExecutionSummary, StoredExecution

SINGLE_EXECUTION_STATUS = "completed"


def _scored_and_passed_counts(runs: Sequence[StrategyRun]) -> tuple[int, int]:
    evaluations = [run.evaluation for run in runs if run.evaluation is not None]
    return len(evaluations), sum(evaluation.passed for evaluation in evaluations)


def summarize_batch(job: BatchJob) -> ExecutionSummary:
    scored_count, passed_count = _scored_and_passed_counts(job.runs)
    return ExecutionSummary(
        execution_id=job.job_id,
        kind="batch",
        status=job.status.value,
        question=job.query,
        knowledge_base_ids=tuple(job.knowledge_base_ids),
        strategies=tuple(job.strategies),
        index_ids=tuple(job.index_ids),
        run_count=len(job.runs),
        scored_count=scored_count,
        passed_count=passed_count,
        created_at=job.created_at,
        finished_at=job.finished_at,
    )


def summarize_evaluation(job: EvaluationJob) -> ExecutionSummary:
    runs = [run for case_result in job.cases for run in case_result.runs]
    scored_count, passed_count = _scored_and_passed_counts(runs)
    return ExecutionSummary(
        execution_id=job.job_id,
        kind="evaluation",
        status=job.status.value,
        question=f"Dataset {job.dataset_id}, {len(job.cases)} questions",
        knowledge_base_ids=tuple(job.knowledge_base_ids),
        strategies=tuple(job.strategies),
        index_ids=tuple(job.index_ids),
        run_count=len(runs),
        scored_count=scored_count,
        passed_count=passed_count,
        created_at=job.created_at,
        finished_at=job.finished_at,
    )


def summarize_single(result: RAGResult, evaluation: AnswerEvaluation | None) -> ExecutionSummary:
    return ExecutionSummary(
        execution_id=result.trace_id or uuid4().hex,
        kind="single",
        status=SINGLE_EXECUTION_STATUS,
        question=result.query,
        knowledge_base_ids=result.knowledge_base_ids,
        strategies=(result.strategy,),
        index_ids=(result.index_id,),
        run_count=1,
        scored_count=0 if evaluation is None else 1,
        passed_count=int(evaluation is not None and evaluation.passed),
        created_at=result.created_at,
        finished_at=datetime.now(UTC),
    )


def record_batch(history: ExecutionHistoryStore, job: BatchJob) -> None:
    snapshot = BatchJobSnapshot.model_validate(job)
    history.save(
        StoredExecution(summary=summarize_batch(job), payload_json=snapshot.model_dump_json())
    )


def record_evaluation(history: ExecutionHistoryStore, job: EvaluationJob) -> None:
    history.save(
        StoredExecution(summary=summarize_evaluation(job), payload_json=job.model_dump_json())
    )


def record_single(
    history: ExecutionHistoryStore, result: RAGResult, evaluation: AnswerEvaluation | None
) -> None:
    single = SingleExecution(result=result, evaluation=evaluation)
    history.save(
        StoredExecution(
            summary=summarize_single(result, evaluation), payload_json=single.model_dump_json()
        )
    )


def load_execution(history: ExecutionHistoryStore, execution_id: str) -> ExecutionRecord:
    stored = history.get(execution_id)
    try:
        return _execution_record(stored.summary, stored.payload_json)
    except ValidationError as error:
        raise UnreadableExecutionRecordError(execution_id=execution_id) from error


def _execution_record(summary: ExecutionSummary, payload_json: str) -> ExecutionRecord:
    match summary.kind:
        case "batch":
            return ExecutionRecord(
                summary=summary, batch=BatchJobSnapshot.model_validate_json(payload_json)
            )
        case "evaluation":
            return ExecutionRecord(
                summary=summary, evaluation=EvaluationJob.model_validate_json(payload_json)
            )
        case "single":
            return ExecutionRecord(
                summary=summary, single=SingleExecution.model_validate_json(payload_json)
            )

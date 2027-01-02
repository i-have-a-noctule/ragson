from collections.abc import Sequence

from ragson_cli.mcp.schemas.experiments import (
    CaseDetail,
    CaseFilter,
    CaseOrder,
    CasePage,
    CaseResultView,
    CaseRow,
    ContenderAnswer,
    ContenderLabel,
    ExperimentPayload,
    PassageView,
    RunVerdict,
    RunView,
)

# Mirrors CORRECTNESS_THRESHOLD in ragson_sdk.evaluation.aggregation.
CORRECTNESS_THRESHOLD = 0.5
CORRECTNESS_METRIC = "correctness_probability"
JUDGE_CRITERIA = (
    "correctness_probability",
    "answer_completeness",
    "context_faithfulness",
    "question_relevance",
)
PASSAGE_CHARACTERS = 1_500
FAILED_QUALITY = 0.0
PASSED_QUALITY = 1.0


def contender_labels(experiment: ExperimentPayload) -> list[ContenderLabel]:
    return [
        contender.model_copy(update={"number": position + 1})
        for position, contender in enumerate(experiment.contenders)
    ]


def contender_id_of(experiment: ExperimentPayload, contender: str) -> str | None:
    """The id of the contender named `contender`, by name first, then by id."""
    by_name = next(
        (label for label in experiment.contenders if label.name == contender),
        None,
    )
    by_id = next(
        (label for label in experiment.contenders if label.contender_id == contender),
        None,
    )
    match = by_name or by_id
    return match.contender_id if match else None


def run_quality(run: RunView, *, judged: bool) -> float | None:
    if run.status == "failed":
        return FAILED_QUALITY
    if run.status != "done" or run.evaluation is None:
        return None
    if not judged:
        return PASSED_QUALITY if run.evaluation.passed else FAILED_QUALITY
    return run.evaluation.reference_metrics.get(CORRECTNESS_METRIC)


def run_verdict(run: RunView | None, *, judged: bool) -> RunVerdict:
    if run is None:
        return RunVerdict.PENDING
    if run.status == "failed":
        return RunVerdict.FAILED
    if run.status != "done" or run.evaluation is None:
        return RunVerdict.PENDING
    if run_quality(run, judged=judged) is None:
        return RunVerdict.NOT_JUDGED
    return RunVerdict.CORRECT if _is_right_answer(run) else RunVerdict.WRONG


def _is_right_answer(run: RunView) -> bool:
    if run.evaluation is None:
        return False
    correctness = run.evaluation.reference_metrics.get(CORRECTNESS_METRIC)
    if correctness is None:
        return run.evaluation.passed
    return correctness >= CORRECTNESS_THRESHOLD


def _run_of(case_result: CaseResultView, contender_id: str) -> RunView | None:
    return next((run for run in case_result.runs if run.contender_id == contender_id), None)


def _case_row(experiment: ExperimentPayload, case_result: CaseResultView) -> CaseRow:
    judged = experiment.correctness_judge_configured
    runs = {
        contender.contender_id: _run_of(case_result, contender.contender_id)
        for contender in experiment.contenders
    }
    return CaseRow(
        case_id=case_result.case.case_id,
        question=case_result.case.question,
        category=case_result.category,
        verdicts={
            contender_id: run_verdict(run, judged=judged) for contender_id, run in runs.items()
        },
        qualities={
            contender_id: run_quality(run, judged=judged) if run else None
            for contender_id, run in runs.items()
        },
    )


def _category_key(row: CaseRow) -> tuple[bool, str]:
    return (row.category is None, row.category or "")


def _ease_of(row: CaseRow) -> float:
    qualities = [quality or 0.0 for quality in row.qualities.values()]
    return sum(qualities) / len(qualities) if qualities else 0.0


def _is_kept(row: CaseRow, case_filter: CaseFilter, baseline_contender_id: str | None) -> bool:
    verdicts = list(row.verdicts.values())
    if case_filter == CaseFilter.DISAGREE:
        return len(set(verdicts)) > 1
    if case_filter == CaseFilter.BASELINE_NOT_RIGHT:
        return (
            baseline_contender_id is not None
            and row.verdicts.get(baseline_contender_id) != RunVerdict.CORRECT
        )
    if case_filter == CaseFilter.NOBODY_RIGHT:
        return RunVerdict.CORRECT not in verdicts
    return True


def case_rows(
    experiment: ExperimentPayload, *, case_filter: CaseFilter, order: CaseOrder
) -> list[CaseRow]:
    rows = sorted(
        (_case_row(experiment, case_result) for case_result in experiment.cases),
        key=_category_key,
    )
    baseline_contender_id = experiment.baseline_contender_id or (
        experiment.contenders[0].contender_id if experiment.contenders else None
    )
    kept = [row for row in rows if _is_kept(row, case_filter, baseline_contender_id)]
    if order == CaseOrder.HARDEST:
        return sorted(kept, key=_ease_of)
    return kept


def case_page(rows: Sequence[CaseRow], *, offset: int, limit: int, questions_url: str) -> CasePage:
    page_end = offset + limit
    return CasePage(
        rows=list(rows[offset:page_end]),
        total=len(rows),
        offset=offset,
        next_offset=page_end if page_end < len(rows) else None,
        questions_url=questions_url,
    )


def case_detail(
    experiment: ExperimentPayload,
    case_id: str,
    *,
    ui_url: str,
    passage_characters: int = PASSAGE_CHARACTERS,
) -> CaseDetail | None:
    case_result = next(
        (candidate for candidate in experiment.cases if candidate.case.case_id == case_id), None
    )
    if case_result is None:
        return None
    judged = experiment.correctness_judge_configured
    return CaseDetail(
        case_id=case_id,
        question=case_result.case.question,
        expected_answer=case_result.case.expected_answer,
        category=case_result.category,
        answers=[
            _contender_answer(
                contender.contender_id,
                _run_of(case_result, contender.contender_id),
                judged=judged,
                passage_characters=passage_characters,
            )
            for contender in experiment.contenders
        ],
        ui_url=ui_url,
    )


def _contender_answer(
    contender_id: str, run: RunView | None, *, judged: bool, passage_characters: int
) -> ContenderAnswer:
    result = run.result if run else None
    evaluation = run.evaluation if run else None
    metrics = (
        {**evaluation.reference_free_metrics, **evaluation.reference_metrics} if evaluation else {}
    )
    return ContenderAnswer(
        contender_id=contender_id,
        verdict=run_verdict(run, judged=judged),
        quality=run_quality(run, judged=judged) if run else None,
        answer=result.answer if result else None,
        error=(run.error or run.evaluation_error) if run else None,
        judge_scores={
            criterion: metrics[criterion] for criterion in JUDGE_CRITERIA if criterion in metrics
        },
        evaluator_scores=evaluation.custom_metrics if evaluation else {},
        metric_reasons={
            **evaluation.metric_reasons,
            **evaluation.custom_metric_reasons,
            **evaluation.custom_metric_errors,
        }
        if evaluation
        else {},
        passages=[
            PassageView(
                source_path=chunk.concept_path,
                heading_path=chunk.heading_path,
                score=chunk.score,
                text=chunk.text[:passage_characters],
                truncated=len(chunk.text) > passage_characters,
            )
            for chunk in (result.chunks if result else [])
        ],
        latency_ms=result.latency_ms if result else None,
        stage_latency_ms=result.latency_breakdown if result else {},
        cost_usd=result.token_usage.cost_usd if result else None,
        cost_is_estimated=result.token_usage.cost_is_estimated if result else False,
    )

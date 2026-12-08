from collections import defaultdict
from collections.abc import Sequence
from statistics import fmean
from typing import get_args

from rag_sdk.evaluation.schemas import JudgeCriterion
from rag_server.judge_check.schemas import (
    CriterionAgreement,
    Disagreement,
    GoldenLabel,
    JudgedGoldenCase,
    LabelAgreement,
)

VERDICT_THRESHOLD = 0.5


def verdict_of(probability: float) -> bool:
    return probability >= VERDICT_THRESHOLD


def _readings(
    judged_cases: Sequence[JudgedGoldenCase],
) -> list[tuple[JudgedGoldenCase, JudgeCriterion, bool, float]]:
    return [
        (judged_case, criterion, expected, judged_case.judgment.probabilities[criterion])
        for judged_case in judged_cases
        if judged_case.judgment is not None
        for criterion, expected in judged_case.case.expected.items()
        if criterion in judged_case.judgment.probabilities
    ]


def _mean_or_none(values: list[float]) -> float | None:
    return fmean(values) if values else None


def criterion_agreements(judged_cases: Sequence[JudgedGoldenCase]) -> list[CriterionAgreement]:
    readings = _readings(judged_cases)
    agreements: list[CriterionAgreement] = []
    for criterion in get_args(JudgeCriterion):
        criterion_readings = [
            (expected, probability)
            for _, read_criterion, expected, probability in readings
            if read_criterion == criterion
        ]
        if not criterion_readings:
            continue
        agreeing_count = sum(
            verdict_of(probability) == expected for expected, probability in criterion_readings
        )
        agreements.append(
            CriterionAgreement(
                criterion=criterion,
                accuracy=agreeing_count / len(criterion_readings),
                false_passes=sum(
                    verdict_of(probability) and not expected
                    for expected, probability in criterion_readings
                ),
                false_fails=sum(
                    expected and not verdict_of(probability)
                    for expected, probability in criterion_readings
                ),
                mean_probability_when_true=_mean_or_none(
                    [probability for expected, probability in criterion_readings if expected]
                ),
                mean_probability_when_false=_mean_or_none(
                    [probability for expected, probability in criterion_readings if not expected]
                ),
            )
        )
    return agreements


def label_agreements(judged_cases: Sequence[JudgedGoldenCase]) -> list[LabelAgreement]:
    outcomes_by_label: dict[GoldenLabel, list[bool]] = defaultdict(list)
    case_ids_by_label: dict[GoldenLabel, set[str]] = defaultdict(set)
    for judged_case, _, expected, probability in _readings(judged_cases):
        outcomes_by_label[judged_case.case.label].append(verdict_of(probability) == expected)
        case_ids_by_label[judged_case.case.label].add(judged_case.case.case_id)
    return [
        LabelAgreement(
            label=label,
            case_count=len(case_ids_by_label[label]),
            accuracy=sum(outcomes) / len(outcomes),
        )
        for label, outcomes in outcomes_by_label.items()
    ]


def disagreements(judged_cases: Sequence[JudgedGoldenCase]) -> list[Disagreement]:
    return [
        Disagreement(
            case_id=judged_case.case.case_id,
            criterion=criterion,
            expected=expected,
            probability=probability,
        )
        for judged_case, criterion, expected, probability in _readings(judged_cases)
        if verdict_of(probability) != expected
    ]

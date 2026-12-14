from collections.abc import Sequence
from importlib.resources import files
from typing import TextIO

from ragson_sdk.evaluation.base import AnswerJudge
from ragson_sdk.evaluation.errors import AnswerJudgeError
from ragson_sdk.evaluation.schemas import AnswerJudgmentRequest
from ragson_server.judge_check.agreement import (
    criterion_agreements,
    disagreements,
    label_agreements,
)
from ragson_server.judge_check.schemas import (
    CriterionAgreement,
    GoldenCase,
    GoldenSet,
    JudgedGoldenCase,
)

GOLDEN_SET_FILE = "golden_set.json"
DEFAULT_MINIMUM_ACCURACY = 0.9
EXIT_CODE_AGREES = 0
EXIT_CODE_BELOW_MINIMUM = 1
EXIT_CODE_NO_JUDGE = 2
EXIT_CODE_JUDGE_FAILED = 3


def golden_cases() -> tuple[GoldenCase, ...]:
    golden_set_text = files("ragson_server.judge_check").joinpath(GOLDEN_SET_FILE).read_text()
    return GoldenSet.model_validate_json(golden_set_text).cases


async def judged_case(judge: AnswerJudge, case: GoldenCase) -> JudgedGoldenCase:
    request = AnswerJudgmentRequest(
        question=case.question,
        answer=case.answer,
        context_texts=case.context_texts,
        expected_answer=case.expected_answer,
    )
    try:
        return JudgedGoldenCase(case=case, judgment=await judge.judge(request))
    except AnswerJudgeError as error:
        return JudgedGoldenCase(case=case, error=str(error))


def _optional_probability(probability: float | None) -> str:
    return "-" if probability is None else f"{probability:.2f}"


def _write_criterion_table(rows: Sequence[CriterionAgreement], output: TextIO) -> None:
    output.write(
        f"{'criterion':<26}{'accuracy':>9}{'false pass':>12}{'false fail':>12}"
        f"{'mean p (true)':>15}{'mean p (false)':>16}\n"
    )
    for row in rows:
        output.write(
            f"{row.criterion:<26}{row.accuracy:>9.2f}{row.false_passes:>12}"
            f"{row.false_fails:>12}{_optional_probability(row.mean_probability_when_true):>15}"
            f"{_optional_probability(row.mean_probability_when_false):>16}\n"
        )


def _write_label_table(judged_cases: Sequence[JudgedGoldenCase], output: TextIO) -> None:
    output.write(f"\n{'label':<18}{'cases':>6}{'accuracy':>10}\n")
    for label_row in label_agreements(judged_cases):
        output.write(f"{label_row.label:<18}{label_row.case_count:>6}{label_row.accuracy:>10.2f}\n")


def _write_disagreements(judged_cases: Sequence[JudgedGoldenCase], output: TextIO) -> None:
    disagreement_rows = disagreements(judged_cases)
    if disagreement_rows:
        output.write("\ndisagreements:\n")
    for disagreement in disagreement_rows:
        output.write(
            f"  {disagreement.case_id:<24}{disagreement.criterion:<26}"
            f"expected {str(disagreement.expected).lower():<6}p={disagreement.probability:.2f}\n"
        )


def _write_judge_failures(judged_cases: Sequence[JudgedGoldenCase], output: TextIO) -> None:
    failed_cases = [judged for judged in judged_cases if judged.error is not None]
    if failed_cases:
        output.write("\njudge failures:\n")
    for failed_case in failed_cases:
        output.write(f"  {failed_case.case.case_id:<24}{failed_case.error}\n")


def write_report(
    judge: AnswerJudge,
    judged_cases: Sequence[JudgedGoldenCase],
    rows: Sequence[CriterionAgreement],
    output: TextIO,
) -> None:
    output.write(
        f"judge: {judge.model_name} · prompt {judge.prompt_version_for(())} · "
        f"{len(judged_cases)} cases\n\n"
    )
    _write_criterion_table(rows, output)
    _write_label_table(judged_cases, output)
    _write_disagreements(judged_cases, output)
    _write_judge_failures(judged_cases, output)


async def run_check(
    judge: AnswerJudge,
    cases: Sequence[GoldenCase],
    *,
    minimum_accuracy: float,
    output: TextIO,
) -> int:
    judged_cases = [await judged_case(judge, case) for case in cases]
    rows = criterion_agreements(judged_cases)
    write_report(judge, judged_cases, rows, output)
    if any(judged.error is not None for judged in judged_cases):
        output.write("\nFAIL: the judge failed on some cases\n")
        return EXIT_CODE_JUDGE_FAILED
    below_minimum = [row for row in rows if row.accuracy < minimum_accuracy]
    for row in below_minimum:
        output.write(
            f"\nFAIL: {row.criterion} accuracy {row.accuracy:.2f} is below {minimum_accuracy:.2f}\n"
        )
    return EXIT_CODE_BELOW_MINIMUM if below_minimum else EXIT_CODE_AGREES

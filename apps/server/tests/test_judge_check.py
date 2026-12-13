import io
from collections import Counter
from typing import ClassVar, get_args, override

from ragson_sdk.decisions.base import DecisionModel
from ragson_sdk.decisions.schemas import DecisionModelName, DecisionRequest, DecisionResult
from ragson_sdk.evaluation.evaluators.decision_answer_judge import DecisionAnswerJudge
from ragson_server.judge_check.__main__ import main
from ragson_server.judge_check.check import (
    EXIT_CODE_AGREES,
    EXIT_CODE_BELOW_MINIMUM,
    EXIT_CODE_NO_JUDGE,
    golden_cases,
    run_check,
)
from ragson_server.judge_check.schemas import GoldenCase, GoldenLabel

MINIMUM_CASES_PER_LABEL = 4
INVERTED_CASE_ID = "partial-es-01"
INVERTED_CRITERION = "answer_completeness"


class LabelReadingDecisionModel(DecisionModel):
    """Answers like the golden labels, except for one inverted case and criterion."""

    name: ClassVar[DecisionModelName] = DecisionModelName.LITELLM

    def __init__(self, cases: tuple[GoldenCase, ...]) -> None:
        super().__init__()
        self._cases_by_answer = {case.answer: case for case in cases}

    @property
    @override
    def model_name(self) -> str:
        return "label-reading-decision-model"

    @override
    async def _decide(self, request: DecisionRequest) -> DecisionResult:
        case = self._cases_by_answer[request.context["answer"]]
        expected_by_question = {str(criterion): label for criterion, label in case.expected.items()}
        probabilities: dict[str, float] = {}
        for question in request.questions:
            agrees = not (
                case.case_id == INVERTED_CASE_ID and question.question_id == INVERTED_CRITERION
            )
            label_is_true = expected_by_question[question.question_id]
            probabilities[question.question_id] = 1.0 if label_is_true == agrees else 0.0
        return DecisionResult(probabilities=probabilities)


def test_the_golden_set_covers_every_label_in_both_languages():
    cases = golden_cases()
    cases_per_label = Counter(case.label for case in cases)

    assert set(cases_per_label) == set(get_args(GoldenLabel))
    assert min(cases_per_label.values()) >= MINIMUM_CASES_PER_LABEL
    assert sum("-es-" in case.case_id for case in cases) * 2 == len(cases)
    assert len({case.case_id for case in cases}) == len(cases)


async def test_one_inverted_answer_shows_as_one_disagreement():
    cases = golden_cases()
    judge = DecisionAnswerJudge(decision_model=LabelReadingDecisionModel(cases))
    report = io.StringIO()

    exit_code = await run_check(judge, cases, minimum_accuracy=0.9, output=report)

    disagreement_lines = report.getvalue().split("disagreements:\n")[1].strip().splitlines()
    assert exit_code == EXIT_CODE_AGREES
    assert len(disagreement_lines) == 1
    assert INVERTED_CASE_ID in disagreement_lines[0]
    assert INVERTED_CRITERION in disagreement_lines[0]
    assert (
        await run_check(judge, cases, minimum_accuracy=1.0, output=io.StringIO())
        == EXIT_CODE_BELOW_MINIMUM
    )


def test_no_decision_model_exits_with_the_configuration_hint(mocker, capsys):
    mocker.patch("ragson_server.judge_check.__main__.get_default_answer_judge", return_value=None)

    exit_code = main([])

    assert exit_code == EXIT_CODE_NO_JUDGE
    assert "DECISION_CONNECTION_ID" in capsys.readouterr().err

import re
from collections.abc import Sequence
from typing import ClassVar, override

from ragson_sdk.evaluation.base import AnswerJudge, HallucinationDetector
from ragson_sdk.evaluation.evaluators.decision_answer_judge import judge_prompt_version
from ragson_sdk.evaluation.schemas import (
    AnswerJudgeName,
    AnswerJudgment,
    AnswerJudgmentRequest,
    FlaggedSpan,
    HallucinationDetectionRequest,
    HallucinationDetectorName,
    JudgeCriterion,
    JudgePrompt,
)

INVENTED_CLAIM_MARKER = "INVENTED"
FAKE_FLAGGED_SPAN_CONFIDENCE = 0.9
FAKE_JUDGE_PROMPT_VERSION = "fake-prompt"


class FakeHallucinationDetector(HallucinationDetector):
    name: ClassVar[HallucinationDetectorName] = HallucinationDetectorName.LETTUCEDETECT

    @property
    @override
    def model_name(self) -> str:
        return "fake-hallucination-detector"

    @override
    async def _detect(self, request: HallucinationDetectionRequest) -> Sequence[FlaggedSpan]:
        return [
            FlaggedSpan(
                text=INVENTED_CLAIM_MARKER,
                start=match.start(),
                end=match.end(),
                confidence=FAKE_FLAGGED_SPAN_CONFIDENCE,
            )
            for match in re.finditer(INVENTED_CLAIM_MARKER, request.answer)
        ]


def _holds(*, is_true: bool) -> float:
    return 1.0 if is_true else 0.0


class FakeAnswerJudge(AnswerJudge):
    name: ClassVar[AnswerJudgeName] = AnswerJudgeName.DECISION

    def __init__(self) -> None:
        super().__init__()
        self.calls: list[AnswerJudgmentRequest] = []

    @property
    @override
    def model_name(self) -> str:
        return "fake-answer-judge"

    @override
    def prompt_version_for(self, prompts: Sequence[JudgePrompt]) -> str:
        return judge_prompt_version(prompts) if prompts else FAKE_JUDGE_PROMPT_VERSION

    @override
    async def _judge(self, request: AnswerJudgmentRequest) -> AnswerJudgment:
        self.calls.append(request)
        answer = request.answer.lower()
        probabilities: dict[JudgeCriterion, float] = {
            "context_faithfulness": _holds(is_true=INVENTED_CLAIM_MARKER.lower() not in answer),
            "question_relevance": _holds(is_true=bool(answer.strip())),
        }
        if request.expected_answer is not None:
            has_expected_answer = request.expected_answer.lower() in answer
            probabilities["correctness_probability"] = _holds(is_true=has_expected_answer)
            probabilities["answer_completeness"] = _holds(is_true=has_expected_answer)
        return AnswerJudgment(
            judge=self.name,
            prompt_version=self.prompt_version_for(request.prompts),
            probabilities=probabilities,
        )

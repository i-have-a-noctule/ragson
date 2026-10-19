import re
from collections.abc import Sequence
from typing import ClassVar

from typing_extensions import override

from rag_sdk.evaluation.base import CorrectnessJudge, HallucinationDetector
from rag_sdk.evaluation.schemas import (
    CorrectnessJudgeName,
    CorrectnessJudgment,
    CorrectnessJudgmentRequest,
    FlaggedSpan,
    HallucinationDetectionRequest,
    HallucinationDetectorName,
)

INVENTED_CLAIM_MARKER = "INVENTED"
FAKE_FLAGGED_SPAN_CONFIDENCE = 0.9


class FakeHallucinationDetector(HallucinationDetector):
    name: ClassVar[HallucinationDetectorName] = HallucinationDetectorName.LETTUCEDETECT

    @property
    @override
    def model_name(self) -> str:
        return "fake-hallucination-detector"

    @override
    def _detect(self, request: HallucinationDetectionRequest) -> Sequence[FlaggedSpan]:
        return [
            FlaggedSpan(
                text=INVENTED_CLAIM_MARKER,
                start=match.start(),
                end=match.end(),
                confidence=FAKE_FLAGGED_SPAN_CONFIDENCE,
            )
            for match in re.finditer(INVENTED_CLAIM_MARKER, request.answer)
        ]


class FakeCorrectnessJudge(CorrectnessJudge):
    name: ClassVar[CorrectnessJudgeName] = CorrectnessJudgeName.DECISION

    def __init__(self) -> None:
        super().__init__()
        self.calls: list[CorrectnessJudgmentRequest] = []

    @property
    @override
    def model_name(self) -> str:
        return "fake-correctness-judge"

    @override
    def _judge(self, request: CorrectnessJudgmentRequest) -> CorrectnessJudgment:
        self.calls.append(request)
        is_correct = request.expected_answer.lower() in request.answer.lower()
        return CorrectnessJudgment(judge=self.name, probability_correct=1.0 if is_correct else 0.0)

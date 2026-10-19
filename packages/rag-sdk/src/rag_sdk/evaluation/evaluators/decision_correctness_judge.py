from typing_extensions import override

from rag_sdk.decisions.base import DecisionModel
from rag_sdk.decisions.errors import DecisionFailedError
from rag_sdk.decisions.schemas import DecisionQuestion, DecisionRequest
from rag_sdk.evaluation.base import CorrectnessJudge
from rag_sdk.evaluation.errors import CorrectnessJudgeError
from rag_sdk.evaluation.schemas import (
    CorrectnessJudgeName,
    CorrectnessJudgment,
    CorrectnessJudgmentRequest,
)
from rag_sdk.tracing.base import TracingRuntime

CORRECTNESS_QUESTION_ID = "matches_expected_answer"
CORRECTNESS_INSTRUCTIONS = (
    "Does `answer` state the same facts as `expected_answer` for `question`, "
    "without contradicting it? Extra correct detail is fine; a missing or wrong key fact "
    "is not. When `expected_answer` says the topic is not covered, `answer` must also "
    "decline to answer."
)
CORRECTNESS_CRITERIA: dict[str, str] = {
    "true": "Every key fact of expected_answer appears in answer and nothing contradicts it.",
    "false": "A key fact is missing, wrong, or contradicted, or answer invents an answer "
    "the expected_answer says is not covered.",
}
CORRECTNESS_QUESTION = DecisionQuestion(
    question_id=CORRECTNESS_QUESTION_ID,
    instructions=CORRECTNESS_INSTRUCTIONS,
    criteria=CORRECTNESS_CRITERIA,
)


class DecisionCorrectnessJudge(CorrectnessJudge):
    name = CorrectnessJudgeName.DECISION

    def __init__(
        self, *, decision_model: DecisionModel, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        self._decision_model = decision_model

    @property
    @override
    def model_name(self) -> str:
        return self._decision_model.model_name

    @override
    def _judge(self, request: CorrectnessJudgmentRequest) -> CorrectnessJudgment:
        try:
            decision = self._decision_model.decide(
                DecisionRequest(
                    context={
                        "question": request.question,
                        "expected_answer": request.expected_answer,
                        "answer": request.answer,
                    },
                    questions=(CORRECTNESS_QUESTION,),
                )
            )
        except DecisionFailedError as error:
            raise CorrectnessJudgeError(f"decision request failed: {error}") from error
        return CorrectnessJudgment(
            judge=self.name,
            probability_correct=decision.probabilities[CORRECTNESS_QUESTION_ID],
            usage=decision.usage,
        )

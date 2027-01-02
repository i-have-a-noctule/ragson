import json
from collections.abc import Sequence
from hashlib import sha256
from typing import override

from ragson_sdk.core.errors import ProviderAccountPausedError
from ragson_sdk.decisions.base import DecisionModel
from ragson_sdk.decisions.errors import DecisionFailedError
from ragson_sdk.decisions.schemas import DecisionQuestion, DecisionRequest
from ragson_sdk.evaluation.base import AnswerJudge
from ragson_sdk.evaluation.errors import AnswerJudgeError
from ragson_sdk.evaluation.evaluator_prompts import rendered_context
from ragson_sdk.evaluation.schemas import (
    AnswerJudgeName,
    AnswerJudgment,
    AnswerJudgmentRequest,
    JudgeCriterion,
    JudgePrompt,
)
from ragson_sdk.tracing.base import TracingRuntime

PROMPT_VERSION_LENGTH = 12
IGNORE_CITATIONS = (
    " Ignore the bracket citations in `answer`, like [concepts/hybrid.md], and a line that "
    "starts with 'Passages used:'."
)
KEY_FACT = " A key fact is a fact that `question` asks for. Background details are not key facts."

JUDGE_QUESTIONS: dict[JudgeCriterion, DecisionQuestion] = {
    "correctness_probability": DecisionQuestion(
        question_id="correctness_probability",
        instructions=(
            "Does `answer` give the main answer of `expected_answer` for `question`, "
            "without a wrong fact or a contradiction? Extra correct detail is fine, and a "
            "missing secondary fact is judged by another question. When `expected_answer` "
            "says the topic is not covered, `answer` must also decline."
            f"{IGNORE_CITATIONS}"
        ),
        criteria={
            "true": "answer gives the main answer of expected_answer, and no fact in answer "
            "is wrong or contradicts expected_answer.",
            "false": "A fact in answer is wrong or contradicts expected_answer, answer declines "
            "although expected_answer gives an answer, or answer invents an answer that "
            "expected_answer says is not covered.",
        },
    ),
    "answer_completeness": DecisionQuestion(
        question_id="answer_completeness",
        instructions=(
            "Does `answer` include every key fact of `expected_answer`? When "
            "`expected_answer` says the topic is not covered, a decline is complete."
            f"{KEY_FACT}{IGNORE_CITATIONS}"
        ),
        criteria={
            "true": "Every key fact of expected_answer appears in answer.",
            "false": "At least one key fact of expected_answer is missing from answer.",
        },
    ),
    "context_faithfulness": DecisionQuestion(
        question_id="context_faithfulness",
        instructions=(
            "Is every claim in `answer` supported by `context`? A refusal that says the "
            "context does not cover the question is faithful."
            f"{IGNORE_CITATIONS}"
        ),
        criteria={
            "true": "Each claim of answer is stated or directly implied by context.",
            "false": "answer contains a claim that context does not support.",
        },
    ),
    "question_relevance": DecisionQuestion(
        question_id="question_relevance",
        instructions=(
            "Does `answer` address what `question` asks, without going off topic?"
            f"{IGNORE_CITATIONS}"
        ),
        criteria={
            "true": "answer responds to the question that was asked.",
            "false": "answer responds to a different question or avoids it without reason.",
        },
    ),
}
REFERENCE_CRITERIA: frozenset[JudgeCriterion] = frozenset(
    {"correctness_probability", "answer_completeness"}
)


def judge_questions(prompts: Sequence[JudgePrompt]) -> dict[JudgeCriterion, DecisionQuestion]:
    """The default questions, with each edited criterion in the place of its default."""
    edited_questions: dict[JudgeCriterion, DecisionQuestion] = {
        prompt.criterion: _question_of(prompt) for prompt in prompts
    }
    return {**JUDGE_QUESTIONS, **edited_questions}


def judge_prompt_version(prompts: Sequence[JudgePrompt]) -> str:
    questions = [question.model_dump() for question in judge_questions(prompts).values()]
    digest = sha256(json.dumps(questions, sort_keys=True).encode()).hexdigest()
    return digest[:PROMPT_VERSION_LENGTH]


def _question_of(prompt: JudgePrompt) -> DecisionQuestion:
    return DecisionQuestion(
        question_id=prompt.criterion,
        instructions=prompt.instructions,
        criteria={"true": prompt.pass_criterion, "false": prompt.fail_criterion},
    )


def default_judge_prompt(criterion: JudgeCriterion) -> JudgePrompt:
    question = JUDGE_QUESTIONS[criterion]
    return JudgePrompt(
        criterion=criterion,
        instructions=question.instructions,
        pass_criterion=question.criteria["true"],
        fail_criterion=question.criteria["false"],
    )


def asked_criteria(request: AnswerJudgmentRequest) -> tuple[JudgeCriterion, ...]:
    has_reference = request.expected_answer is not None
    return tuple(
        criterion
        for criterion in JUDGE_QUESTIONS
        if has_reference or criterion not in REFERENCE_CRITERIA
    )


def judge_context(request: AnswerJudgmentRequest) -> dict[str, str]:
    context = {
        "question": request.question,
        "answer": request.answer,
        "context": rendered_context(request.context_texts),
    }
    if request.expected_answer is not None:
        context["expected_answer"] = request.expected_answer
    return context


class DecisionAnswerJudge(AnswerJudge):
    name = AnswerJudgeName.DECISION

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
    def prompt_version_for(self, prompts: Sequence[JudgePrompt]) -> str:
        return judge_prompt_version(prompts)

    @override
    async def _judge(self, request: AnswerJudgmentRequest) -> AnswerJudgment:
        criteria = asked_criteria(request)
        questions = judge_questions(request.prompts)
        try:
            decision = await self._decision_model.decide(
                DecisionRequest(
                    context=judge_context(request),
                    questions=tuple(questions[criterion] for criterion in criteria),
                )
            )
        except ProviderAccountPausedError:
            raise
        except DecisionFailedError as error:
            raise AnswerJudgeError(f"decision request failed: {error}") from error
        return AnswerJudgment(
            judge=self.name,
            prompt_version=self.prompt_version_for(request.prompts),
            probabilities={criterion: decision.probabilities[criterion] for criterion in criteria},
            usage=decision.usage,
        )

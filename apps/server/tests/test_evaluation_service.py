from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path
from typing import ClassVar, override

import pytest

from ragson_sdk.answering.contract import REFUSAL_SENTENCE
from ragson_sdk.answering.prompts import MAX_ANSWER_PASSAGE_CHARACTERS
from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.decisions.base import DecisionModel
from ragson_sdk.decisions.errors import DecisionRequestError
from ragson_sdk.decisions.schemas import DecisionModelName, DecisionRequest, DecisionResult
from ragson_sdk.embeddings.schemas import EmbeddingRequest
from ragson_sdk.evaluation.base import AnswerJudge, HallucinationDetector
from ragson_sdk.evaluation.errors import AnswerJudgeError, HallucinationDetectorError
from ragson_sdk.evaluation.evaluators.answer_evaluator import AnswerEvaluator
from ragson_sdk.evaluation.evaluators.decision_answer_judge import (
    JUDGE_QUESTIONS,
    DecisionAnswerJudge,
    judge_prompt_version,
)
from ragson_sdk.evaluation.schemas import (
    AnswerEvaluation,
    AnswerEvaluationRequest,
    AnswerJudgmentRequest,
    EvaluationCase,
    FlaggedSpan,
    HallucinationDetectionRequest,
    JudgePrompt,
    ScoringSwitches,
)
from ragson_sdk.evaluation.text_analysis import strip_citations
from ragson_sdk.strategies.schemas import RAGResult, TokenUsage
from ragson_sdk.testing.evaluation import INVENTED_CLAIM_MARKER, FakeHallucinationDetector
from ragson_server.application.evaluation.factory import AnswerEvaluatorFactory
from ragson_server.infrastructure.testsets.testset_files import read_testset_files
from tests.conftest import TestHarness, build_harness

EXAMPLES_DIRECTORY = Path(__file__).resolve().parents[3] / "examples"
SHIPPED_TESTSETS_DIRECTORY = EXAMPLES_DIRECTORY / "testsets"
PTO_POLICY_TEXT = "Full-time employees receive 26 vacation days per year plus 2 personal days."
PTO_CASE = EvaluationCase(
    case_id="pto",
    question="How many vacation days?",
    expected_answer="26 vacation days",
    expected_source_paths=("policies/pto.md",),
)


class BrokenDetector(FakeHallucinationDetector):
    @override
    async def _detect(self, request: HallucinationDetectionRequest) -> Sequence[FlaggedSpan]:
        raise HallucinationDetectorError("model weights missing")


class RecordingDetector(FakeHallucinationDetector):
    def __init__(self) -> None:
        super().__init__()
        self.answers: list[str] = []

    @override
    async def _detect(self, request: HallucinationDetectionRequest) -> Sequence[FlaggedSpan]:
        self.answers.append(request.answer)
        return []


class ScriptedDecisionModel(DecisionModel):
    name: ClassVar[DecisionModelName] = DecisionModelName.LITELLM

    def __init__(self, *, probability: float | None) -> None:
        super().__init__()
        self._probability = probability
        self.requests: list[DecisionRequest] = []

    @property
    @override
    def model_name(self) -> str:
        return "scripted-decision-model"

    @override
    async def _decide(self, request: DecisionRequest) -> DecisionResult:
        self.requests.append(request)
        if self._probability is None:
            raise DecisionRequestError("decision request failed: HTTP 429")
        return DecisionResult(
            probabilities={
                question.question_id: self._probability for question in request.questions
            }
        )


def make_result(answer: str) -> RAGResult:
    return RAGResult(
        strategy="simple",
        query=PTO_CASE.question,
        knowledge_base_ids=("noctule_corp",),
        answer=answer,
        chunks=(
            RetrievedChunk(
                chunk_id="pto::0",
                knowledge_base_id="noctule_corp",
                concept_path="policies/pto.md",
                ordinal=0,
                text=PTO_POLICY_TEXT,
                content_hash="pto",
                score=1.0,
            ),
        ),
        trace=(),
        token_usage=TokenUsage(),
        latency_ms=1.0,
        model="fake-chat",
        created_at=datetime.now(UTC),
    )


def evaluator_for(
    harness: TestHarness,
    *,
    hallucination_detector: HallucinationDetector | None = None,
    judge: AnswerJudge | None = None,
) -> AnswerEvaluator:
    return AnswerEvaluatorFactory(
        settings=harness.settings,
        hallucination_detector=hallucination_detector or FakeHallucinationDetector(),
        tracing=harness.tracing,
    ).evaluator(embedding_model=harness.embedding_model, judge=judge)


async def evaluate(
    evaluator: AnswerEvaluator, answer: str, case: EvaluationCase | None = None
) -> AnswerEvaluation:
    return await evaluator.evaluate(AnswerEvaluationRequest(result=make_result(answer), case=case))


async def test_the_judge_reads_every_passage_as_the_answer_model_read_it(tmp_path):
    harness = build_harness(tmp_path)
    long_text = "x" * (MAX_ANSWER_PASSAGE_CHARACTERS + 100)
    concept_read = (
        make_result("")
        .chunks[0]
        .model_copy(update={"chunk_id": "pto::doc", "text": "26 days, read whole."})
    )
    result = make_result("Employees receive 26 vacation days.").model_copy(
        update={
            "chunks": (make_result("").chunks[0].model_copy(update={"text": long_text}),),
            "tool_reads": (concept_read,),
        }
    )

    await harness.evaluator.evaluate(AnswerEvaluationRequest(result=result, case=PTO_CASE))

    assert harness.answer_judge.calls[-1].context_texts == (
        long_text[:MAX_ANSWER_PASSAGE_CHARACTERS],
        "26 days, read whole.",
    )


def gate_statuses(evaluation: AnswerEvaluation) -> dict[str, str]:
    return {gate.name: gate.status for gate in evaluation.gates}


async def test_grounded_answer_passes_every_gate(tmp_path):
    harness = build_harness(tmp_path, evaluation_minimum_context_similarity=-1.0)

    evaluation = await evaluate(
        harness.evaluator, "Employees receive 26 vacation days [policies/pto.md]."
    )

    assert evaluation.passed
    assert set(gate_statuses(evaluation).values()) == {"passed"}
    assert evaluation.reference_free_metrics["unsupported_figure_count"] == 0.0
    assert evaluation.reference_free_metrics["hallucinated_character_fraction"] == 0.0
    assert "tool_call_count" not in evaluation.reference_free_metrics
    assert evaluation.reference_metrics == {}


async def test_invented_claim_fails_figure_and_detector_gates(tmp_path):
    harness = build_harness(tmp_path, evaluation_minimum_context_similarity=-1.0)

    evaluation = await evaluate(
        harness.evaluator, f"Employees receive 30 vacation days {INVENTED_CLAIM_MARKER}."
    )

    assert not evaluation.passed
    assert gate_statuses(evaluation)["unsupported_figures"] == "failed"
    assert gate_statuses(evaluation)["hallucination_detector"] == "failed"
    assert evaluation.unsupported_figures == ("30",)
    assert evaluation.flagged_spans[0].text == INVENTED_CLAIM_MARKER


async def test_detector_never_sees_citation_paths(tmp_path):
    harness = build_harness(tmp_path, evaluation_minimum_context_similarity=-1.0)
    detector = RecordingDetector()

    await evaluate(
        evaluator_for(harness, hallucination_detector=detector),
        "Employees receive 26 vacation days [policies/pto.md].",
    )

    (seen_answer,) = detector.answers
    assert "policies/pto.md" not in seen_answer
    assert "26 vacation days" in seen_answer


async def test_mismatch_gate_fails_confident_answers_but_not_refusals_on_weak_retrieval(tmp_path):
    harness = build_harness(tmp_path, evaluation_minimum_context_similarity=0.999)

    confident = await evaluate(harness.evaluator, "Employees receive 26 vacation days.")
    refusal = await evaluate(harness.evaluator, REFUSAL_SENTENCE)

    assert gate_statuses(confident)["retrieval_answer_mismatch"] == "failed"
    assert gate_statuses(refusal)["retrieval_answer_mismatch"] == "passed"


@pytest.mark.parametrize(
    ("answer", "expected_status", "expected_passed"),
    [
        ("Employees receive 26 vacation days.", "failed", False),
        (REFUSAL_SENTENCE, "passed", True),
    ],
)
async def test_mismatch_gate_without_any_passage_passes_only_a_refusal(
    tmp_path, answer, expected_status, expected_passed
):
    harness = build_harness(tmp_path)
    result = make_result(answer).model_copy(update={"chunks": (), "refused": True})

    evaluation = await harness.evaluator.evaluate(AnswerEvaluationRequest(result=result))

    assert gate_statuses(evaluation)["retrieval_answer_mismatch"] == expected_status
    assert evaluation.passed is expected_passed


async def test_detector_failure_is_recorded_as_state_not_raised(tmp_path):
    harness = build_harness(tmp_path, evaluation_minimum_context_similarity=-1.0)

    evaluation = await evaluate(
        evaluator_for(harness, hallucination_detector=BrokenDetector()),
        "Employees receive 26 vacation days.",
    )

    assert gate_statuses(evaluation)["hallucination_detector"] == "not_evaluated"
    assert evaluation.reference_free_metrics["hallucinated_character_fraction"] is None
    assert evaluation.evaluation_errors == ("model weights missing",)
    assert evaluation.passed


async def test_reference_metrics_use_the_judge_and_gold_sources(tmp_path):
    harness = build_harness(tmp_path)
    answer = "Employees receive 26 vacation days [policies/pto.md]."

    with_judge = await evaluate(harness.evaluator, answer, PTO_CASE)
    without_judge = await evaluate(evaluator_for(harness), answer, PTO_CASE)

    assert with_judge.reference_metrics == {
        "correctness_probability": 1.0,
        "answer_completeness": 1.0,
        "token_recall": 1.0,
        "source_recall": 1.0,
        "mean_reciprocal_rank": 1.0,
        "normalized_discounted_cumulative_gain": 1.0,
        "rouge_l_f1": pytest.approx(0.75),
        "hit_rate_at_k": 1.0,
        "precision_at_k": 1.0,
    }
    assert with_judge.reference_free_metrics["context_faithfulness"] == 1.0
    assert with_judge.reference_free_metrics["question_relevance"] == 1.0
    assert harness.answer_judge.calls == [
        AnswerJudgmentRequest(
            question=PTO_CASE.question,
            answer=strip_citations(answer),
            context_texts=(PTO_POLICY_TEXT,),
            expected_answer=PTO_CASE.expected_answer,
        )
    ]
    assert without_judge.reference_metrics["correctness_probability"] is None
    assert without_judge.judge_usage is None


async def test_switches_that_are_off_make_no_scoring_call(tmp_path, monkeypatch):
    harness = build_harness(tmp_path)
    detector = RecordingDetector()
    embedded: list[EmbeddingRequest] = []
    monkeypatch.setattr(
        type(harness.embedding_model), "embed", lambda _model, request: embedded.append(request)
    )
    evaluator = evaluator_for(harness, hallucination_detector=detector, judge=harness.answer_judge)

    evaluation = await evaluator.evaluate(
        AnswerEvaluationRequest(
            result=make_result("Employees receive 26 vacation days."),
            case=PTO_CASE,
            scoring=ScoringSwitches(
                judge=False, context_similarity=False, hallucination_check=False
            ),
        )
    )

    assert (harness.answer_judge.calls, detector.answers, embedded) == ([], [], [])
    assert evaluation.evaluation_errors == ()
    assert evaluation.reference_metrics["correctness_probability"] is None
    assert evaluation.reference_free_metrics["hallucinated_character_fraction"] is None
    assert evaluation.reference_free_metrics["question_context_similarity"] is None
    assert {gate.name: gate.status for gate in evaluation.gates} == {
        "unsupported_figures": "passed",
        "hallucination_detector": "not_evaluated",
        "retrieval_answer_mismatch": "not_evaluated",
    }


async def test_one_evaluation_makes_one_judge_call(tmp_path):
    harness = build_harness(tmp_path)
    decision_model = ScriptedDecisionModel(probability=0.8)

    evaluation = await evaluate(
        evaluator_for(harness, judge=DecisionAnswerJudge(decision_model=decision_model)),
        "Employees receive 26 vacation days.",
        PTO_CASE,
    )

    assert len(decision_model.requests) == 1
    assert evaluation.judge_usage is not None
    assert evaluation.judge_model == "scripted-decision-model"
    assert evaluation.judge_prompt_version == judge_prompt_version(())


async def test_decision_judge_asks_four_questions_with_a_case_and_reads_each_probability():
    decision_model = ScriptedDecisionModel(probability=0.87)
    judge = DecisionAnswerJudge(decision_model=decision_model)

    judgment = await judge.judge(
        AnswerJudgmentRequest(
            question="Q?",
            answer="26 days",
            context_texts=("First passage.", "Second passage."),
            expected_answer="26 days",
        )
    )

    (request,) = decision_model.requests
    assert judgment.prompt_version == judge_prompt_version(())
    assert judgment.probabilities == {
        "correctness_probability": 0.87,
        "answer_completeness": 0.87,
        "context_faithfulness": 0.87,
        "question_relevance": 0.87,
    }
    assert request.context == {
        "question": "Q?",
        "answer": "26 days",
        "context": (
            "[1]\n<passage>\nFirst passage.\n</passage>\n\n"
            "[2]\n<passage>\nSecond passage.\n</passage>"
        ),
        "expected_answer": "26 days",
    }


def test_the_version_of_the_default_judge_prompts_never_changes_by_accident():
    """Another default version marks every comparison with a stored experiment as judge changed."""
    assert judge_prompt_version(()) == "acac2803c502"


async def test_an_edited_criterion_replaces_only_its_own_question():
    decision_model = ScriptedDecisionModel(probability=0.87)
    strict_relevance = JudgePrompt(
        criterion="question_relevance",
        instructions="Does `answer` name the policy?",
        pass_criterion="It names the policy.",
        fail_criterion="It names no policy.",
    )

    judgment = await DecisionAnswerJudge(decision_model=decision_model).judge(
        AnswerJudgmentRequest(
            question="Q?", answer="26 days", context_texts=(), prompts=(strict_relevance,)
        )
    )

    (request,) = decision_model.requests
    faithfulness, relevance = request.questions
    assert faithfulness == JUDGE_QUESTIONS["context_faithfulness"]
    assert relevance.instructions == strict_relevance.instructions
    assert relevance.criteria == {
        "true": strict_relevance.pass_criterion,
        "false": strict_relevance.fail_criterion,
    }
    assert judgment.prompt_version == judge_prompt_version((strict_relevance,))
    assert judgment.prompt_version != judge_prompt_version(())


async def test_decision_judge_asks_only_reference_free_questions_without_a_case():
    decision_model = ScriptedDecisionModel(probability=0.6)
    judge = DecisionAnswerJudge(decision_model=decision_model)

    judgment = await judge.judge(AnswerJudgmentRequest(question="Q?", answer="A", context_texts=()))

    (request,) = decision_model.requests
    assert [question.question_id for question in request.questions] == [
        "context_faithfulness",
        "question_relevance",
    ]
    assert "expected_answer" not in request.context
    assert request.context["context"] == "(no passages were retrieved)"
    assert set(judgment.probabilities) == {"context_faithfulness", "question_relevance"}


async def test_decision_judge_failures_become_metric_errors_not_crashes(tmp_path):
    harness = build_harness(tmp_path)
    failing_judge = DecisionAnswerJudge(decision_model=ScriptedDecisionModel(probability=None))

    with pytest.raises(AnswerJudgeError, match="HTTP 429"):
        await failing_judge.judge(
            AnswerJudgmentRequest(
                question="Q?", answer="26", context_texts=(), expected_answer="26"
            )
        )
    evaluation = await evaluate(
        evaluator_for(harness, judge=failing_judge),
        "Employees receive 26 vacation days.",
        PTO_CASE,
    )
    assert evaluation.reference_metrics["correctness_probability"] is None
    assert "HTTP 429" in evaluation.metric_errors["correctness_probability"]
    assert "HTTP 429" in evaluation.metric_errors["context_faithfulness"]
    assert evaluation.judge_usage is None


def test_shipped_demo_testset_is_valid():
    testsets_by_id = {
        testset.testset_id: testset for testset in read_testset_files(SHIPPED_TESTSETS_DIRECTORY)
    }
    testset = testsets_by_id["demo_noctule_corp"]
    knowledge_base_root = EXAMPLES_DIRECTORY / "knowledge_bases"

    assert testset.name == "Demo · Noctule Corp"
    assert len(testset.cases) == 40
    assert testset.knowledge_base_ids == ("demo_noctule_corp",)
    assert all(case.category for case in testset.cases)
    assert all(
        (knowledge_base_root / "demo_noctule_corp" / source_path).is_file()
        for case in testset.cases
        for source_path in case.expected_source_paths
    )

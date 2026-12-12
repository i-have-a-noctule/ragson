import pytest

from rag_sdk.decisions.errors import DecisionFailedError
from rag_sdk.evaluation.errors import CustomEvaluatorError
from rag_sdk.evaluation.evaluator_prompts import (
    evaluator_variables,
    evaluator_version,
    rendered_instruction,
    unknown_placeholders,
)
from rag_sdk.evaluation.evaluators.decision_custom_evaluator import DecisionCustomEvaluator
from rag_sdk.evaluation.schemas import (
    CustomEvaluationRequest,
    CustomEvaluatorDefinition,
    EvaluatorVariables,
)
from rag_sdk.testing.decisions import FakeDecisionModel

VARIABLES = EvaluatorVariables(
    question="Who covers fire?", answer="Policy POL-221.", passages="[1] x"
)
CONCISE = CustomEvaluatorDefinition(
    evaluator_id="concise",
    name="Concise",
    instruction="Question: {{question}}\nAnswer: {{ answer }}",
    pass_criterion="Short.",
    fail_criterion="Long.",
)


def test_rendered_instruction_puts_the_case_values_in_the_placeholders():
    assert rendered_instruction(CONCISE.instruction, VARIABLES) == (
        "Question: Who covers fire?\nAnswer: Policy POL-221."
    )


def test_unknown_placeholders_names_only_the_unknown_ones():
    assert unknown_placeholders("{{questoin}} {{answer}}") == {"questoin"}


def test_the_version_changes_with_a_criterion():
    changed = CONCISE.model_copy(update={"fail_criterion": "Very long."})

    assert len(evaluator_version(CONCISE)) == 12
    assert evaluator_version(changed) != evaluator_version(CONCISE)


def test_evaluator_variables_number_the_passages_and_join_the_sources():
    variables = evaluator_variables(
        question="q",
        answer="a",
        context_texts=("first", "second"),
        expected_answer=None,
        category=None,
        expected_source_paths=(),
    )

    assert variables.passages == "[1] first\n\n[2] second"
    assert variables.expected_sources is None


def test_the_decision_evaluator_scores_the_probability_of_pass():
    decision_model = FakeDecisionModel(probabilities={"concise": 0.8})
    evaluator = DecisionCustomEvaluator(decision_model=decision_model)

    outcome = evaluator.evaluate_answer(
        CustomEvaluationRequest(evaluator=CONCISE, variables=VARIABLES)
    )

    assert outcome.score == pytest.approx(0.8)
    assert "Concise" in outcome.reason
    assert decision_model.requests[0].questions[0].instructions.startswith("Question: Who")


def test_an_evaluator_that_needs_a_missing_value_is_not_applicable():
    decision_model = FakeDecisionModel()
    needs_reference = CONCISE.model_copy(update={"instruction": "Expected: {{expected_answer}}"})

    outcome = DecisionCustomEvaluator(decision_model=decision_model).evaluate_answer(
        CustomEvaluationRequest(evaluator=needs_reference, variables=VARIABLES)
    )

    assert outcome.score is None
    assert "expected_answer" in outcome.reason
    assert decision_model.requests == []


def test_a_failed_decision_raises_a_custom_evaluator_error():
    decision_model = FakeDecisionModel(failure=DecisionFailedError("timeout"))

    with pytest.raises(CustomEvaluatorError, match="timeout"):
        DecisionCustomEvaluator(decision_model=decision_model).evaluate_answer(
            CustomEvaluationRequest(evaluator=CONCISE, variables=VARIABLES)
        )

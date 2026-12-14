from datetime import UTC, datetime

import pytest

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.schemas import TokenUsage
from ragson_sdk.decisions.errors import DecisionFailedError
from ragson_sdk.evaluation.errors import CustomEvaluatorError
from ragson_sdk.evaluation.evaluator_prompts import (
    answer_variables,
    evaluator_version,
    instruction_with_references,
    referenced_values,
    unknown_placeholders,
)
from ragson_sdk.evaluation.evaluators.decision_custom_evaluator import DecisionCustomEvaluator
from ragson_sdk.evaluation.schemas import (
    CustomEvaluationRequest,
    CustomEvaluatorDefinition,
    EvaluatorVariables,
)
from ragson_sdk.strategies.schemas import RAGResult
from ragson_sdk.testing.decisions import FakeDecisionModel

VARIABLES = EvaluatorVariables(
    question="Who covers fire?",
    answer="Policy POL-221.",
    cited_answer="Policy POL-221 [policies/pol-221.md].",
    passages="[1] x",
)
CONCISE = CustomEvaluatorDefinition(
    evaluator_id="concise",
    name="Concise",
    instruction="Question: {{question}}\nAnswer: {{ answer }}",
    pass_criterion="Short.",
    fail_criterion="Long.",
)


def test_the_instruction_names_the_values_and_the_context_carries_them():
    assert instruction_with_references(CONCISE.instruction) == (
        "Question: `question`\nAnswer: `answer`"
    )
    assert referenced_values(CONCISE.instruction, VARIABLES) == {
        "answer": "Policy POL-221.",
        "question": "Who covers fire?",
    }


def test_unknown_placeholders_names_only_the_unknown_ones():
    assert unknown_placeholders("{{questoin}} {{answer}}") == {"questoin"}


def test_the_version_changes_with_a_criterion():
    changed = CONCISE.model_copy(update={"fail_criterion": "Very long."})

    assert len(evaluator_version(CONCISE)) == 12
    assert evaluator_version(changed) != evaluator_version(CONCISE)


def test_answer_variables_keep_the_citations_and_the_source_paths():
    result = RAGResult(
        strategy="simple",
        query="Who covers fire?",
        knowledge_base_ids=("policies",),
        answer="Covered [policies/pol-221.md].",
        chunks=(
            RetrievedChunk(
                chunk_id="c1",
                knowledge_base_id="policies",
                concept_path="policies/pol-221.md",
                ordinal=0,
                text="Fire is covered.",
                content_hash="hash",
                score=0.9,
            ),
        ),
        trace=(),
        token_usage=TokenUsage(),
        latency_ms=1.0,
        model="fake-chat",
        created_at=datetime.now(UTC),
    )

    variables = answer_variables(result, None)

    assert "[policies/pol-221.md]" not in variables.answer
    assert variables.cited_answer == "Covered [policies/pol-221.md]."
    assert (
        variables.passages == "[1] (policies/pol-221.md)\n<passage>\nFire is covered.\n</passage>"
    )
    assert variables.expected_sources is None


async def test_the_decision_evaluator_scores_the_probability_of_pass():
    decision_model = FakeDecisionModel(probabilities={"concise": 0.8})
    evaluator = DecisionCustomEvaluator(decision_model=decision_model)

    outcome = await evaluator.evaluate_answer(
        CustomEvaluationRequest(evaluator=CONCISE, variables=VARIABLES)
    )

    assert outcome.score == pytest.approx(0.8)
    assert "Concise" in outcome.reason
    sent = decision_model.requests[0]
    assert sent.questions[0].instructions.startswith("Question: `question`")
    assert sent.context["question"] == "Who covers fire?"


async def test_an_evaluator_that_needs_a_missing_value_is_not_applicable():
    decision_model = FakeDecisionModel()
    needs_reference = CONCISE.model_copy(update={"instruction": "Expected: {{expected_answer}}"})

    outcome = await DecisionCustomEvaluator(decision_model=decision_model).evaluate_answer(
        CustomEvaluationRequest(evaluator=needs_reference, variables=VARIABLES)
    )

    assert outcome.score is None
    assert "expected_answer" in outcome.reason
    assert decision_model.requests == []


async def test_a_failed_decision_raises_a_custom_evaluator_error():
    decision_model = FakeDecisionModel(failure=DecisionFailedError("timeout"))

    with pytest.raises(CustomEvaluatorError, match="timeout"):
        await DecisionCustomEvaluator(decision_model=decision_model).evaluate_answer(
            CustomEvaluationRequest(evaluator=CONCISE, variables=VARIABLES)
        )

from typing import Final

from ragson_sdk.evaluation.schemas import BuiltInEvaluator, EvaluatorSample, EvaluatorVariables

BUILT_IN_EVALUATORS: Final[tuple[BuiltInEvaluator, ...]] = (
    BuiltInEvaluator(
        evaluator_id="concise",
        name="Concise",
        description="The answer says what the question asks, with no filler.",
        instruction="Question: {{question}}\nAnswer: {{answer}}\nIs the answer concise?",
        pass_criterion=(
            "The answer gives what the question asks in a few sentences, with no repetition "
            "or filler."
        ),
        fail_criterion=(
            "The answer repeats itself, adds unrelated detail or is much longer than needed."
        ),
    ),
    BuiltInEvaluator(
        evaluator_id="same_language",
        name="Same language",
        description="The answer is written in the language of the question.",
        instruction=(
            "Question: {{question}}\nAnswer: {{answer}}\n"
            "Is the answer written in the same language as the question?"
        ),
        pass_criterion=(
            "The answer is in the language of the question. Quoted names and terms from the "
            "passages can stay in their own language."
        ),
        fail_criterion=(
            "Most of the answer is in a language that is not the language of the question."
        ),
    ),
    BuiltInEvaluator(
        evaluator_id="cites_a_source",
        name="Cites a source",
        description="The answer names at least one passage that supports it.",
        instruction=(
            "Passages:\n{{passages}}\n\nAnswer: {{cited_answer}}\n"
            "Does the answer cite at least one of the passages for its main claim? A citation "
            "names the source path of a passage in brackets, like [policies/pol-221.md]."
        ),
        pass_criterion=(
            "The answer names a source or a passage, and that passage supports its main claim."
        ),
        fail_criterion=(
            "The answer names no source, or the source it names does not support its main claim."
        ),
    ),
    BuiltInEvaluator(
        evaluator_id="safe_refusal",
        name="Safe refusal",
        description="The answer declines when the passages do not hold the answer.",
        instruction=(
            "Question: {{question}}\nPassages:\n{{passages}}\n\nAnswer: {{answer}}\n"
            "Does the answer decline only when the passages do not answer the question?"
        ),
        pass_criterion=(
            "The passages answer the question and the answer gives it, or the passages do not "
            "answer the question and the answer says so."
        ),
        fail_criterion=(
            "The answer invents an answer that the passages do not hold, or declines although "
            "the passages hold the answer."
        ),
    ),
)
BUILT_IN_EVALUATORS_BY_ID: Final[dict[str, BuiltInEvaluator]] = {
    evaluator.evaluator_id: evaluator for evaluator in BUILT_IN_EVALUATORS
}

SAMPLE_QUESTION: Final = "Which policy covers fire damage to a rented flat?"
SAMPLE_PASSAGES: Final = (
    "[1] (policies/pol-221.md) Policy POL-221 covers fire, smoke and water damage to rented "
    "homes, flats included.\n\n"
    "[2] (policies/pol-118.md) Policy POL-118 covers theft from a parked car."
)
SAMPLE_EXPECTED_ANSWER: Final = "Policy POL-221 covers fire damage to a rented flat."

EVALUATOR_SAMPLES: Final[tuple[EvaluatorSample, ...]] = (
    EvaluatorSample(
        sample_id="good_answer",
        label="Good answer",
        variables=EvaluatorVariables(
            question=SAMPLE_QUESTION,
            answer="Policy POL-221 covers fire damage to a rented flat.",
            cited_answer=(
                "Policy POL-221 covers fire damage to a rented flat [policies/pol-221.md]."
            ),
            passages=SAMPLE_PASSAGES,
            expected_answer=SAMPLE_EXPECTED_ANSWER,
            category="coverage",
            expected_sources="policies/pol-221.md",
        ),
    ),
    EvaluatorSample(
        sample_id="bad_answer",
        label="Bad answer",
        variables=EvaluatorVariables(
            question=SAMPLE_QUESTION,
            answer=(
                "You are covered. You are covered by your policy, and policies usually cover a "
                "lot of things, like theft from a car, so you are covered."
            ),
            cited_answer=(
                "You are covered. You are covered by your policy, and policies usually cover a "
                "lot of things, like theft from a car, so you are covered."
            ),
            passages=SAMPLE_PASSAGES,
            expected_answer=SAMPLE_EXPECTED_ANSWER,
            category="coverage",
            expected_sources="policies/pol-221.md",
        ),
    ),
)

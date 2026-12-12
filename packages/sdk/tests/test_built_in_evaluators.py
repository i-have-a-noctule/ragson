from ragson_sdk.evaluation.built_in_evaluators import BUILT_IN_EVALUATORS, EVALUATOR_SAMPLES
from ragson_sdk.evaluation.evaluator_prompts import missing_values, unknown_placeholders


def test_every_built_in_evaluator_uses_only_known_placeholders():
    for evaluator in BUILT_IN_EVALUATORS:
        assert unknown_placeholders(evaluator.instruction) == frozenset()


def test_every_built_in_evaluator_applies_to_every_sample():
    for evaluator in BUILT_IN_EVALUATORS:
        for sample in EVALUATOR_SAMPLES:
            assert missing_values(evaluator.instruction, sample.variables) == frozenset()

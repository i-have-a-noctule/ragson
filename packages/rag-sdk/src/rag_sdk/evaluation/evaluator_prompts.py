import json
import re
from collections.abc import Sequence
from hashlib import sha256
from typing import Final

from rag_sdk.evaluation.schemas import (
    CustomEvaluatorDefinition,
    EvaluationCase,
    EvaluatorVariables,
)
from rag_sdk.evaluation.text_analysis import strip_citations
from rag_sdk.strategies.schemas import RAGResult

PLACEHOLDER_PATTERN: Final = re.compile(r"\{\{\s*([a-z_]+)\s*\}\}")
EVALUATOR_VERSION_LENGTH: Final = 12
EVALUATOR_VARIABLE_NAMES: Final = frozenset(EvaluatorVariables.model_fields)
NO_CONTEXT: Final = "(no passages were retrieved)"
NO_VALUE: Final = "(none)"


def placeholders_of(instruction: str) -> frozenset[str]:
    return frozenset(match.group(1) for match in PLACEHOLDER_PATTERN.finditer(instruction))


def unknown_placeholders(instruction: str) -> frozenset[str]:
    return placeholders_of(instruction) - EVALUATOR_VARIABLE_NAMES


def missing_values(instruction: str, variables: EvaluatorVariables) -> frozenset[str]:
    values = variables.model_dump()
    return frozenset(name for name in placeholders_of(instruction) if values.get(name) is None)


def rendered_instruction(instruction: str, variables: EvaluatorVariables) -> str:
    values = variables.model_dump()
    return PLACEHOLDER_PATTERN.sub(
        lambda match: values.get(match.group(1)) or NO_VALUE, instruction
    )


def evaluator_version(evaluator: CustomEvaluatorDefinition) -> str:
    signature = json.dumps(
        [evaluator.instruction, evaluator.pass_criterion, evaluator.fail_criterion]
    )
    return sha256(signature.encode()).hexdigest()[:EVALUATOR_VERSION_LENGTH]


def rendered_context(context_texts: Sequence[str]) -> str:
    if not context_texts:
        return NO_CONTEXT
    return "\n\n".join(
        f"[{position}] {text}" for position, text in enumerate(context_texts, start=1)
    )


def evaluator_variables(
    *,
    question: str,
    answer: str,
    context_texts: Sequence[str],
    expected_answer: str | None,
    category: str | None,
    expected_source_paths: Sequence[str],
) -> EvaluatorVariables:
    return EvaluatorVariables(
        question=question,
        answer=answer,
        passages=rendered_context(context_texts),
        expected_answer=expected_answer,
        category=category,
        expected_sources="\n".join(expected_source_paths) or None,
    )


def answer_variables(result: RAGResult, case: EvaluationCase | None) -> EvaluatorVariables:
    return evaluator_variables(
        question=result.query,
        answer=strip_citations(result.answer),
        context_texts=tuple(chunk.text for chunk in result.chunks),
        expected_answer=case.expected_answer if case else None,
        category=case.category if case else None,
        expected_source_paths=case.expected_source_paths if case else (),
    )

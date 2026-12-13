import json
import re
from collections.abc import Sequence
from hashlib import sha256
from typing import Final

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.evaluation.schemas import (
    CustomEvaluatorDefinition,
    EvaluationCase,
    EvaluatorVariables,
)
from ragson_sdk.evaluation.text_analysis import strip_citations
from ragson_sdk.prompts.passages import passage_block
from ragson_sdk.strategies.schemas import RAGResult

PLACEHOLDER_PATTERN: Final = re.compile(r"\{\{\s*([a-z_]+)\s*\}\}")
EVALUATOR_VERSION_LENGTH: Final = 12
EVALUATOR_VARIABLE_NAMES: Final = frozenset(EvaluatorVariables.model_fields)
NO_CONTEXT: Final = "(no passages were retrieved)"


def placeholders_of(instruction: str) -> frozenset[str]:
    return frozenset(match.group(1) for match in PLACEHOLDER_PATTERN.finditer(instruction))


def unknown_placeholders(instruction: str) -> frozenset[str]:
    return placeholders_of(instruction) - EVALUATOR_VARIABLE_NAMES


def missing_values(instruction: str, variables: EvaluatorVariables) -> frozenset[str]:
    values_by_name = variables.model_dump()
    return frozenset(
        name for name in placeholders_of(instruction) if values_by_name.get(name) is None
    )


def instruction_with_references(instruction: str) -> str:
    """The instruction with each placeholder named as a value of the call context, never filled in.

    The case values are untrusted text, so they travel as data and the instruction stays fixed.
    """
    return PLACEHOLDER_PATTERN.sub(lambda match: f"`{match.group(1)}`", instruction)


def referenced_values(instruction: str, variables: EvaluatorVariables) -> dict[str, str]:
    values_by_name = variables.model_dump()
    return {
        name: value
        for name in sorted(placeholders_of(instruction))
        if isinstance(value := values_by_name.get(name), str)
    }


def evaluator_version(evaluator: CustomEvaluatorDefinition) -> str:
    signature = json.dumps(
        [evaluator.instruction, evaluator.pass_criterion, evaluator.fail_criterion]
    )
    return sha256(signature.encode()).hexdigest()[:EVALUATOR_VERSION_LENGTH]


def rendered_context(context_texts: Sequence[str]) -> str:
    if not context_texts:
        return NO_CONTEXT
    return "\n\n".join(
        passage_block(f"[{position}]", text) for position, text in enumerate(context_texts, start=1)
    )


def rendered_sourced_passages(chunks: Sequence[RetrievedChunk]) -> str:
    if not chunks:
        return NO_CONTEXT
    return "\n\n".join(
        passage_block(f"[{position}] ({chunk.concept_path})", chunk.text)
        for position, chunk in enumerate(chunks, start=1)
    )


def answer_variables(result: RAGResult, case: EvaluationCase | None) -> EvaluatorVariables:
    return EvaluatorVariables(
        question=result.query,
        answer=strip_citations(result.answer),
        cited_answer=result.answer,
        passages=rendered_sourced_passages(result.passages_read()),
        expected_answer=case.expected_answer if case else None,
        category=case.category if case else None,
        expected_sources=("\n".join(case.expected_source_paths) or None) if case else None,
    )

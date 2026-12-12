import re
from collections.abc import Mapping

from ragson_sdk.knowledge.schemas import ConceptDoc
from ragson_server.agents.testset_generation.schemas import (
    UNANSWERABLE_EXPECTED_ANSWER,
    GeneratedCase,
)
from ragson_server.infrastructure.app_database.schemas import QueryType

WHITESPACE = re.compile(r"\s+")
MARKDOWN_EMPHASIS = re.compile(r"[*_`]")
TYPOGRAPHIC_EQUIVALENTS = str.maketrans(
    {
        "\u2018": "'",
        "\u2019": "'",
        "\u201c": '"',
        "\u201d": '"',
        "\u2013": "-",
        "\u2014": "-",
        "\u00a0": " ",
    }
)
MINIMUM_PATHS_FOR_COMBINED_TYPES = 2
COMBINED_QUERY_TYPES = frozenset({QueryType.MULTI_HOP, QueryType.COMPARATIVE})


def _normalised(text: str) -> str:
    unified = MARKDOWN_EMPHASIS.sub("", text.translate(TYPOGRAPHIC_EQUIVALENTS))
    return WHITESPACE.sub(" ", unified).strip().casefold()


def with_fixed_unanswerable_answer(case: GeneratedCase) -> GeneratedCase:
    if case.query_type is not QueryType.UNANSWERABLE:
        return case
    return case.model_copy(update={"expected_answer": UNANSWERABLE_EXPECTED_ANSWER})


def _unanswerable_failure(case: GeneratedCase) -> str | None:
    if case.expected_source_paths or case.evidence:
        return "an unanswerable case cites sources"
    return None


def _citation_failure(
    case: GeneratedCase, concepts_by_path: Mapping[str, ConceptDoc]
) -> str | None:
    cited_paths = set(case.expected_source_paths)
    unknown_paths = sorted(cited_paths - concepts_by_path.keys())
    if unknown_paths:
        return f"unknown concept path {unknown_paths[0]}"
    quoted_paths = {quote.concept_path for quote in case.evidence}
    unquoted_paths = sorted(cited_paths - quoted_paths)
    if unquoted_paths:
        return f"no evidence quote for {unquoted_paths[0]}"
    uncited_quote = next(
        (quote for quote in case.evidence if quote.concept_path not in cited_paths), None
    )
    if uncited_quote is not None:
        return f"quote from {uncited_quote.concept_path}, which is not an expected source"
    missing_quote = next(
        (
            quote
            for quote in case.evidence
            if _normalised(quote.quote)
            not in _normalised(concepts_by_path[quote.concept_path].body)
        ),
        None,
    )
    if missing_quote is not None:
        return f"quote not found in {missing_quote.concept_path}"
    return None


def _cardinality_failure(case: GeneratedCase, current_paths: frozenset[str]) -> str | None:
    cited_paths = set(case.expected_source_paths)
    if not cited_paths:
        return "no expected source paths"
    needs_two_sources = case.query_type in COMBINED_QUERY_TYPES
    if needs_two_sources and len(cited_paths) < MINIMUM_PATHS_FOR_COMBINED_TYPES:
        return f"a {case.query_type.value} case needs two sources"
    cites_a_current_concept = bool(cited_paths & current_paths)
    if case.query_type is QueryType.TRUST_TRAP and not cites_a_current_concept:
        return "a trust trap must cite the current concept"
    return None


def evidence_failure(
    case: GeneratedCase,
    concepts_by_path: Mapping[str, ConceptDoc],
    *,
    current_paths: frozenset[str],
) -> str | None:
    if case.query_type is QueryType.UNANSWERABLE:
        return _unanswerable_failure(case)
    return _cardinality_failure(case, current_paths) or _citation_failure(case, concepts_by_path)

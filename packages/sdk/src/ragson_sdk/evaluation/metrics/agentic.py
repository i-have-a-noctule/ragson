from collections.abc import Sequence
from typing import ClassVar, override

from pydantic import JsonValue

from ragson_sdk.answering.citations import extract_cited_paths
from ragson_sdk.evaluation.base import Metric
from ragson_sdk.evaluation.schemas import EvaluationEvidence, MetricReading
from ragson_sdk.evaluation.text_analysis import content_tokens
from ragson_sdk.strategies.agent_tools.read_concept import READ_CONCEPT_TOOL_NAME
from ragson_sdk.strategies.agent_tools.search import SEARCH_TOOL_NAME
from ragson_sdk.strategies.schemas import StrategyName, TraceStep

TOOL_STEP_PREFIX = "agent.tool:"
SEARCH_STEP_NAME = f"{TOOL_STEP_PREFIX}{SEARCH_TOOL_NAME}"
AGENTIC_STRATEGIES: frozenset[StrategyName] = frozenset({"just_grep"})


def _search_query(step: TraceStep) -> str:
    arguments: JsonValue = step.detail.get("arguments", {})
    if not isinstance(arguments, dict):
        return ""
    return str(arguments.get("query", ""))


def _duplicate_search_count(trace: Sequence[TraceStep]) -> int:
    seen_queries: set[frozenset[str]] = set()
    duplicates = 0
    for step in trace:
        if step.step != SEARCH_STEP_NAME:
            continue
        normalized_query = frozenset(content_tokens(_search_query(step)))
        if normalized_query in seen_queries:
            duplicates += 1
        seen_queries.add(normalized_query)
    return duplicates


class ToolCallCount(Metric):
    name = "tool_call_count"
    applicable_strategies: ClassVar[frozenset[StrategyName] | None] = AGENTIC_STRATEGIES

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        tool_call_count = sum(
            step.step.startswith(TOOL_STEP_PREFIX) for step in evidence.result.trace
        )
        return MetricReading(
            value=float(tool_call_count), reason=f"{tool_call_count} tool calls in trace"
        )


class DuplicateSearchCount(Metric):
    name = "duplicate_search_count"
    applicable_strategies: ClassVar[frozenset[StrategyName] | None] = AGENTIC_STRATEGIES

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        duplicate_count = _duplicate_search_count(evidence.result.trace)
        return MetricReading(
            value=float(duplicate_count),
            reason=f"{duplicate_count} repeated normalized search queries",
        )


class EvidencePathScore(Metric):
    name = "evidence_path_score"
    applicable_strategies: ClassVar[frozenset[StrategyName] | None] = AGENTIC_STRATEGIES

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        cited_paths = extract_cited_paths(evidence.result.answer)
        if not cited_paths:
            return MetricReading()
        read_paths = {
            chunk.concept_path
            for chunk in evidence.result.tool_reads
            if chunk.signals.found_by == READ_CONCEPT_TOOL_NAME
        }
        matched_paths = sum(path in read_paths for path in cited_paths)
        return MetricReading(
            value=matched_paths / len(cited_paths),
            reason=(
                f"{matched_paths}/{len(cited_paths)} cited paths read via {READ_CONCEPT_TOOL_NAME}"
            ),
        )

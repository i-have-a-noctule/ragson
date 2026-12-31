import json
from collections.abc import Sequence
from typing import ClassVar, override

from pydantic import ValidationError

from ragson_sdk.answering.citations import extract_cited_paths
from ragson_sdk.evaluation.base import Metric
from ragson_sdk.evaluation.schemas import EvaluationEvidence, MetricReading
from ragson_sdk.strategies.agent_tools.grep import GREP_TOOL_NAME, GrepArguments
from ragson_sdk.strategies.agent_tools.read_file import READ_FILE_TOOL_NAME
from ragson_sdk.strategies.schemas import StrategyName, TraceStep

TOOL_STEP_PREFIX = "agent.tool:"
# Runs saved before Just grep hold the old names, and a rescore reads them again.
SEARCH_STEP_NAMES = frozenset({f"{TOOL_STEP_PREFIX}{GREP_TOOL_NAME}", f"{TOOL_STEP_PREFIX}search"})
READING_TOOL_NAMES = frozenset({READ_FILE_TOOL_NAME, "read_concept"})
TOOL_STRATEGIES: frozenset[StrategyName] = frozenset({"just_grep"})


def _search_key(step: TraceStep) -> str:
    """What the step searched. How a grep shows its matches does not make a new search."""
    arguments = step.detail.get("arguments", {})
    try:
        grep = GrepArguments.model_validate(arguments)
    except ValidationError:
        return json.dumps(arguments, sort_keys=True)
    return grep.model_dump_json(include={"pattern", "glob", "ignore_case"})


def _duplicate_search_count(trace: Sequence[TraceStep]) -> int:
    searches = [_search_key(step) for step in trace if step.step in SEARCH_STEP_NAMES]
    return len(searches) - len(set(searches))


class ToolCallCount(Metric):
    name = "tool_call_count"
    applicable_strategies: ClassVar[frozenset[StrategyName] | None] = TOOL_STRATEGIES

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
    applicable_strategies: ClassVar[frozenset[StrategyName] | None] = TOOL_STRATEGIES

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        duplicate_count = _duplicate_search_count(evidence.result.trace)
        return MetricReading(
            value=float(duplicate_count), reason=f"{duplicate_count} repeated searches"
        )


class EvidencePathScore(Metric):
    name = "evidence_path_score"
    applicable_strategies: ClassVar[frozenset[StrategyName] | None] = TOOL_STRATEGIES

    @override
    def _measure(self, evidence: EvaluationEvidence) -> MetricReading:
        cited_paths = extract_cited_paths(evidence.result.answer)
        if not cited_paths:
            return MetricReading()
        read_paths = {
            chunk.concept_path
            for chunk in evidence.result.tool_reads
            if chunk.signals.found_by in READING_TOOL_NAMES
        }
        matched_paths = sum(path in read_paths for path in cited_paths)
        return MetricReading(
            value=matched_paths / len(cited_paths),
            reason=f"{matched_paths}/{len(cited_paths)} cited paths opened by the agent",
        )

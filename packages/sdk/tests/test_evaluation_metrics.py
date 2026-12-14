import math
from datetime import UTC, datetime

import pytest

from ragson_sdk.chunks.schemas import AgentToolName, ChunkSignals, RetrievedChunk
from ragson_sdk.evaluation.agreement import cross_strategy_agreement
from ragson_sdk.evaluation.base import Metric
from ragson_sdk.evaluation.grounding import (
    citations_outside_context,
    sentence_support,
    unsupported_figures,
)
from ragson_sdk.evaluation.metrics.agentic import (
    DuplicateSearchCount,
    EvidencePathScore,
    ToolCallCount,
)
from ragson_sdk.evaluation.metrics.judged import JudgedCompleteness, JudgedCorrectness
from ragson_sdk.evaluation.metrics.retrieval import (
    HitRateAtK,
    MeanReciprocalRank,
    NormalizedDiscountedCumulativeGain,
    PrecisionAtK,
    RougeL,
    SourceRecall,
    TokenRecall,
)
from ragson_sdk.evaluation.schemas import (
    AnswerJudgeName,
    AnswerJudgment,
    EvaluationCase,
    EvaluationEvidence,
)
from ragson_sdk.evaluation.text_analysis import strip_citations
from ragson_sdk.strategies.schemas import RAGResult, StrategyName, TokenUsage, TraceStep

PTO_POLICY_TEXT = (
    "Full-time employees receive 26 vacation days per year plus 2 personal days. "
    "Up to 5 unused days carry over and must be used by 31 March."
)


def make_chunk(
    concept_path: str, text: str = PTO_POLICY_TEXT, found_by: AgentToolName | None = None
) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=f"{concept_path}::0",
        knowledge_base_id="noctule_corp",
        concept_path=concept_path,
        ordinal=0,
        text=text,
        content_hash=concept_path,
        score=1.0,
        signals=ChunkSignals(found_by=found_by),
    )


def make_result(
    answer: str,
    chunks: list[RetrievedChunk],
    trace: list[TraceStep] | None = None,
    strategy: StrategyName = "agentic",
) -> RAGResult:
    return RAGResult(
        strategy=strategy,
        query="How many vacation days?",
        knowledge_base_ids=("noctule_corp",),
        answer=answer,
        chunks=tuple(chunks),
        trace=tuple(trace or ()),
        token_usage=TokenUsage(),
        latency_ms=1.0,
        model="fake-chat",
        created_at=datetime.now(UTC),
    )


def make_evidence(result: RAGResult, case: EvaluationCase | None = None) -> EvaluationEvidence:
    return EvaluationEvidence(
        result=result,
        case=case,
        answer_prose=result.answer,
        answer_is_refusal=False,
        unsupported_figures=(),
    )


def measured(metric: Metric, evidence: EvaluationEvidence) -> float | None:
    return metric.measure(evidence).value


def search_step(query: str) -> TraceStep:
    return TraceStep(
        step="agent.tool:search", detail={"arguments": {"query": query}}, latency_ms=1.0
    )


def test_unsupported_figures_flags_invented_numbers_and_names_only():
    chunks = [make_chunk("policies/pto.md")]

    supported = unsupported_figures("You get 26 vacation days and 2 personal days.", "", chunks)
    invented = unsupported_figures(
        "You get 30 vacation days, approved by Carmen Ortiz.", "", chunks
    )

    assert supported == []
    assert invented == ["30", "Carmen Ortiz"]


def test_unsupported_figures_accepts_figures_taken_from_the_question():
    chunks = [make_chunk("finance/procurement.md", "Purchases above €10,000 need the CFO.")]

    assert (
        unsupported_figures("A €12,000 purchase needs the CFO.", "Who approves €12,000?", chunks)
        == []
    )


def test_sentence_support_scores_overlap_and_skips_cross_language_answers():
    chunks = [make_chunk("policies/pto.md")]

    fully_supported = sentence_support(
        "Full-time employees receive 26 vacation days per year.", chunks
    )
    spanish_answer = sentence_support(
        "Los empleados tienen 26 días de vacaciones y los festivos no se descuentan.", chunks
    )

    assert fully_supported == 1.0
    assert spanish_answer is None


def test_citations_outside_context_counts_paths_never_retrieved():
    chunks = [make_chunk("policies/pto.md")]
    answer = "26 days [policies/pto.md], approved by finance [finance/invented.md]."

    assert citations_outside_context(answer, chunks) == 1


def reference_case(expected_paths: tuple[str, ...], expected_answer: str = "x") -> EvaluationCase:
    return EvaluationCase(
        case_id="case-1",
        question="How many vacation days?",
        expected_answer=expected_answer,
        expected_source_paths=expected_paths,
    )


def test_retrieval_metrics_match_hand_computed_values():
    result = make_result("answer", [make_chunk(path) for path in ("a.md", "b.md", "c.md")])
    evidence = make_evidence(result, reference_case(("b.md", "z.md")))

    assert measured(SourceRecall(), evidence) == 0.5
    assert measured(MeanReciprocalRank(), evidence) == 0.5
    assert measured(NormalizedDiscountedCumulativeGain(), evidence) == pytest.approx(
        (1 / math.log2(3)) / (1 + 1 / math.log2(3))
    )
    assert measured(SourceRecall(), make_evidence(result, reference_case(()))) is None
    unrelated_result = make_result("answer", [make_chunk("x.md")])
    assert (
        measured(MeanReciprocalRank(), make_evidence(unrelated_result, reference_case(("b.md",))))
        == 0.0
    )


def test_reference_metrics_are_not_applicable_without_a_case():
    evidence = make_evidence(make_result("answer", [make_chunk("a.md")]))

    value = SourceRecall().measure(evidence)

    assert value.applicable is False
    assert value.value is None


def test_token_recall_measures_expected_content_found_in_answer():
    evidence = make_evidence(
        make_result("26 vacation days only", []),
        reference_case((), expected_answer="26 vacation days, plus 2 personal days"),
    )

    assert measured(TokenRecall(), evidence) == 0.5


def test_agentic_metrics_count_tool_calls_duplicates_and_evidence_path():
    trace = [
        search_step("vacation days policy"),
        search_step("Policy for vacation days"),
        TraceStep(step="agent.tool:read_concept", detail={}, latency_ms=1.0),
        TraceStep(step="agent.done", detail={}, latency_ms=1.0),
    ]
    chunks = [make_chunk("policies/holidays.md", found_by="search")]
    tool_reads = (make_chunk("policies/pto.md", found_by="read_concept"),)
    answer = "26 days [policies/pto.md]; holidays excluded [policies/holidays.md]."
    evidence = make_evidence(
        make_result(answer, chunks, trace).model_copy(update={"tool_reads": tool_reads})
    )

    assert measured(ToolCallCount(), evidence) == 3.0
    assert measured(DuplicateSearchCount(), evidence) == 1.0
    assert measured(EvidencePathScore(), evidence) == 0.5
    simple_evidence = make_evidence(make_result(answer, chunks, trace, strategy="simple"))
    assert ToolCallCount().measure(simple_evidence).applicable is False


def test_cross_strategy_agreement_averages_figure_overlap_with_other_runs():
    answers = ["26 days and 2 personal days", "26 days and 2 personal days", "30 days"]

    agreements = cross_strategy_agreement(answers)

    assert agreements == [0.5, 0.5, 0.0]
    assert cross_strategy_agreement(answers[:2]) == [None, None]


def test_judged_metrics_read_the_judgment_and_turn_a_failed_judgment_into_an_error():
    case = reference_case(())
    result = make_result("26 days", [])
    judged = make_evidence(result, case).model_copy(
        update={
            "judgment": AnswerJudgment(
                judge=AnswerJudgeName.DECISION,
                prompt_version="v1",
                probabilities={"correctness_probability": 0.9, "answer_completeness": 0.4},
            )
        }
    )
    failed = make_evidence(result, case).model_copy(update={"judgment_error": "HTTP 429"})

    assert measured(JudgedCorrectness(), judged) == 0.9
    assert measured(JudgedCompleteness(), judged) == 0.4
    assert measured(JudgedCorrectness(), make_evidence(result, case)) is None
    assert JudgedCorrectness().measure(failed).error == "HTTP 429"


def rouge_l_of(answer: str) -> float | None:
    case = reference_case((), expected_answer="Employees receive 26 vacation days")
    return measured(RougeL(), make_evidence(make_result(answer, []), case))


def test_rouge_l_is_the_f1_of_the_longest_common_word_sequence():
    assert rouge_l_of("employees receive 26 vacation days") == 1.0
    assert rouge_l_of("nothing alike here") == 0.0
    assert rouge_l_of("") == 0.0
    assert rouge_l_of("Employees get 26 days") == pytest.approx(
        2 * (3 / 4) * (3 / 5) / (3 / 4 + 3 / 5)
    )


def test_hit_rate_and_precision_at_k_measure_the_sources_sent():
    result = make_result("answer", [make_chunk(path) for path in ("a.md", "b.md", "c.md", "d.md")])
    evidence = make_evidence(result, reference_case(("b.md", "z.md")))

    assert measured(HitRateAtK(), evidence) == 1.0
    assert measured(PrecisionAtK(), evidence) == 0.25
    assert "k=4" in (PrecisionAtK().measure(evidence).reason or "")
    nothing_sent = make_evidence(make_result("answer", []), reference_case(("b.md",)))
    assert measured(HitRateAtK(), nothing_sent) == 0.0
    assert measured(PrecisionAtK(), nothing_sent) is None


def test_token_recall_gives_no_credit_for_citation_paths():
    result = make_result("See [recall/terms.md].", [])
    evidence = make_evidence(result, reference_case((), expected_answer="recall terms")).model_copy(
        update={"answer_prose": strip_citations(result.answer)}
    )

    assert measured(TokenRecall(), evidence) == 0.0

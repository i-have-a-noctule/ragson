from collections.abc import Mapping, Sequence

from ragson_sdk.answering.citations import extract_cited_paths
from ragson_sdk.answering.schemas import SentPrompt
from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.query_enrichment.schemas import EnrichmentOutcome, EnrichmentTechnique
from ragson_sdk.selection.schemas import ContextSelectorName, SelectionResult
from ragson_sdk.strategies.schemas import (
    AUDIT_TEXT_CHARACTERS,
    MAXIMUM_AUDIT_PASSAGES,
    AuditDrop,
    AuditDropReason,
    AuditInputRank,
    AuditPassage,
    AuditStage,
    ContextSelection,
)

QUERY_AUDIT_STEP = "query"
ROUTE_WIDENED_NOTE = "No passage matched the routed folders, so the search covered every folder."
JUDGED_IRRELEVANT: AuditDropReason = "judged_irrelevant"
DROP_REASONS_BY_SELECTOR: Mapping[ContextSelectorName, AuditDropReason] = {
    ContextSelectorName.MINIMUM_SCORE: "below_minimum_score",
    ContextSelectorName.JUDGED_RELEVANCE: JUDGED_IRRELEVANT,
}


def chunk_ids_of(chunks: Sequence[RetrievedChunk]) -> frozenset[str]:
    return frozenset(chunk.chunk_id for chunk in chunks)


def audit_passages(
    chunks: Sequence[RetrievedChunk],
    *,
    kept_chunk_ids: frozenset[str],
    previous_ranks: Mapping[str, int],
    input_ranks: Sequence[tuple[str, Mapping[str, int]]] = (),
) -> tuple[AuditPassage, ...]:
    return tuple(
        AuditPassage(
            chunk_id=chunk.chunk_id,
            concept_path=chunk.concept_path,
            rank=rank,
            previous_rank=previous_ranks.get(chunk.chunk_id),
            input_ranks=tuple(
                AuditInputRank(step=step, rank=ranks[chunk.chunk_id])
                for step, ranks in input_ranks
                if chunk.chunk_id in ranks
            ),
            score=chunk.score,
            kept=chunk.chunk_id in kept_chunk_ids,
            text=chunk.text[:AUDIT_TEXT_CHARACTERS],
        )
        for rank, chunk in enumerate(chunks[:MAXIMUM_AUDIT_PASSAGES], start=1)
    )


def ranks_of(passages: Sequence[AuditPassage]) -> dict[str, int]:
    return {passage.chunk_id: passage.rank for passage in passages}


def query_stage(question: str) -> AuditStage:
    return AuditStage(kind="query", step=QUERY_AUDIT_STEP, search_queries=(question,))


def enrichment_stages(outcome: EnrichmentOutcome, *, route_widened: bool) -> tuple[AuditStage, ...]:
    """One stage per technique: each one reads the search queries of the technique before it."""
    stages: list[AuditStage] = []
    input_queries = (outcome.plan.question,)
    for step in outcome.steps:
        stages.append(
            AuditStage(
                kind="query",
                step=f"enrich.{step.technique}",
                latency_ms=step.latency_ms,
                model=step.model,
                usage=_used(step.usage),
                input_queries=input_queries,
                search_queries=step.search_queries,
                root_folders=step.root_folders,
                note=(
                    ROUTE_WIDENED_NOTE
                    if route_widened and step.technique is EnrichmentTechnique.ROUTING
                    else None
                ),
            )
        )
        input_queries = step.search_queries
    return tuple(stages)


def selection_drops(selection: ContextSelection) -> tuple[AuditDrop, ...]:
    selector_drops = tuple(
        drop for selection_result in selection.results for drop in _selector_drops(selection_result)
    )
    top_k_drops = tuple(_drop(chunk, "cut_by_top_k") for chunk in selection.cut_by_top_k)
    same_parent_drops = tuple(_drop(chunk, "same_parent") for chunk in selection.same_parent)
    return (*selector_drops, *same_parent_drops, *top_k_drops)[:MAXIMUM_AUDIT_PASSAGES]


def prompt_stage(sent_prompt: SentPrompt) -> AuditStage:
    return AuditStage(kind="prompt", step=sent_prompt.prompt_name, prompt=sent_prompt)


def answer_stage(
    step: str,
    answer: str,
    *,
    latency_ms: float | None,
    evidence: Sequence[RetrievedChunk],
    model: str | None = None,
    usage: ModelUsage | None = None,
) -> AuditStage:
    return AuditStage(
        kind="answer",
        step=step,
        latency_ms=latency_ms,
        model=model,
        usage=_used(usage),
        answer=answer,
        cited_chunk_ids=cited_chunk_ids(answer, evidence),
    )


def cited_chunk_ids(answer: str, evidence: Sequence[RetrievedChunk]) -> tuple[str, ...]:
    """The evidence whose path the answer cites, in the order of the evidence."""
    cited_paths = frozenset(extract_cited_paths(answer))
    return tuple(
        dict.fromkeys(chunk.chunk_id for chunk in evidence if chunk.concept_path in cited_paths)
    )


def _used(usage: ModelUsage | None) -> ModelUsage | None:
    return usage if usage is not None and (usage.calls or usage.used_tokens) else None


def _selector_drops(selection_result: SelectionResult) -> tuple[AuditDrop, ...]:
    reason = DROP_REASONS_BY_SELECTOR[selection_result.selector]
    return tuple(
        _drop(
            chunk,
            reason,
            detail=chunk.signals.evidence_reason if reason == JUDGED_IRRELEVANT else None,
        )
        for chunk in selection_result.rejected
    )


def _drop(
    chunk: RetrievedChunk, reason: AuditDropReason, *, detail: str | None = None
) -> AuditDrop:
    return AuditDrop(
        chunk_id=chunk.chunk_id,
        concept_path=chunk.concept_path,
        reason=reason,
        score=chunk.score,
        detail=detail or None,
    )

from collections.abc import Generator, Sequence
from contextlib import contextmanager
from time import perf_counter

from pydantic import JsonValue

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.latency import LATENCY_DECIMAL_PLACES, MILLISECONDS_PER_SECOND
from ragson_sdk.core.schemas import JsonObject, ModelUsage, TokenUsage
from ragson_sdk.core.usage_recording import record_usage
from ragson_sdk.query_enrichment.schemas import EnrichmentOutcome
from ragson_sdk.reranking.schemas import RerankResult, RerankStatus
from ragson_sdk.retrieval.schemas import (
    EnrichmentDetails,
    EntityGraphDetails,
    FusionDetails,
    GraphExpansionDetails,
    RetrievalResult,
    SearchDetails,
)
from ragson_sdk.strategies.audit import (
    audit_passages,
    chunk_ids_of,
    enrichment_stages,
    query_stage,
    ranks_of,
)
from ragson_sdk.strategies.schemas import (
    AuditDrop,
    AuditFact,
    AuditStage,
    AuditStageKind,
    EnrichmentSummary,
    TraceStep,
)
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.tracing.payloads import candidates_payload, chunk_score_stats, chunks_payload
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest

SEARCH_KINDS: frozenset[AuditStageKind] = frozenset({"retrieve", "fuse", "graph", "facts"})
DENSE_FALLBACK_NOTE = "No fact helped, so the passages come from the vector search alone."


def _rounded_milliseconds(seconds: float) -> float:
    return round(seconds * MILLISECONDS_PER_SECOND, LATENCY_DECIMAL_PLACES)


class RunStage:
    def __init__(self) -> None:
        self._details: JsonObject = {}

    @property
    def details(self) -> JsonObject:
        return dict(self._details)

    def detail(self, details: JsonObject) -> None:
        self._details.update(details)


class StrategyRun:
    def __init__(self, *, tracing: TracingRuntime) -> None:
        self._tracing = tracing
        self._steps: list[TraceStep] = []
        self._usage = ModelUsage()
        self._started = perf_counter()
        self._last_mark = self._started
        self._enrichment: EnrichmentSummary | None = None
        self._audit: list[AuditStage] = []
        self._ranks_before: dict[str, int] = {}
        self._fusion_inputs: list[tuple[str, dict[str, int]]] = []
        self._parallel_groups = 0
        self._fallbacks: list[str] = []

    @contextmanager
    def stage(self, step_name: str, *, input: JsonValue = None) -> Generator[RunStage, None, None]:
        with self._tracing.span(SpanRequest(name=step_name, input=input)) as observation:
            stage = RunStage()
            yield stage
            self.step(step_name, stage.details)
            observation.update(ObservationUpdate(metadata=stage.details))

    def step(self, step_name: str, detail: JsonObject) -> None:
        now = perf_counter()
        latency_ms = _rounded_milliseconds(now - self._last_mark)
        self._steps.append(TraceStep(step=step_name, detail=detail, latency_ms=latency_ms))
        self._last_mark = now

    def measured_step(self, step_name: str, detail: JsonObject, *, latency_ms: float) -> None:
        """Records a step timed while it ran, and moves the mark past it for the next step."""
        self._append_measured_step(step_name, detail, latency_ms=latency_ms)
        self._move_mark_past(latency_ms)

    def _append_measured_step(
        self, step_name: str, detail: JsonObject, *, latency_ms: float
    ) -> None:
        self._steps.append(
            TraceStep(
                step=step_name,
                detail=detail,
                latency_ms=round(latency_ms, LATENCY_DECIMAL_PLACES),
            )
        )

    def _move_mark_past(self, latency_ms: float) -> None:
        self._last_mark += latency_ms / MILLISECONDS_PER_SECOND

    def add_usage(self, usage: ModelUsage) -> None:
        self._usage = self._usage.plus(usage)
        record_usage(usage)

    def record_retrieval(self, result: RetrievalResult) -> None:
        self._ranks_before = {}
        self._fusion_inputs = []
        match result.details:
            case EnrichmentDetails():
                self._record_enriched_search(result.details, result)
            case FusionDetails():
                self._record_fusion(result.details, result)
            case GraphExpansionDetails():
                self._record_graph_expansion(result.details, result)
            case EntityGraphDetails():
                self._record_entity_graph(result.details, result)
            case None:
                self._record_ranked_list(
                    "retrieve.vector", result.top_k, result.chunks, latency_ms=result.latency_ms
                )
                self._move_mark_past(result.latency_ms)
                self.audit_ranked_stage(
                    "retrieve", result.candidates, kept=result.chunks, usage=result.usage
                )
        self.add_usage(result.usage)

    def record_reranking(
        self,
        step_name: str,
        result: RerankResult,
        selected: Sequence[RetrievedChunk],
        extra_details: JsonObject,
        *,
        latency_ms: float,
    ) -> None:
        self.measured_step(
            step_name,
            {
                "status": result.status.value,
                "error": result.error,
                "candidates": len(result.candidates),
                "kept": len(selected),
                **extra_details,
                "scored_candidates": candidates_payload(result.candidates),
                "chunks": chunks_payload(selected),
                "score_stats": chunk_score_stats(selected),
            },
            latency_ms=latency_ms,
        )
        self.audit_ranked_stage(
            "rerank",
            result.candidates,
            kept=selected,
            note=result.error,
            model=result.model,
            usage=result.usage,
        )
        self.add_usage(result.usage)
        if result.status is RerankStatus.FALLBACK:
            self._fallbacks.append(f"{step_name}: {result.error}")

    def audit_stage(self, stage: AuditStage) -> None:
        self._audit.append(stage)

    def audit_tool_call(
        self,
        arguments: JsonObject,
        touched_chunks: Sequence[RetrievedChunk],
        *,
        position: int | None = None,
        error: str | None = None,
    ) -> None:
        """Audits the tool step just recorded, before the stages its search recorded when given."""
        self._audit.insert(
            len(self._audit) if position is None else position,
            AuditStage(
                kind="tool_call",
                step=self._steps[-1].step,
                latency_ms=self.last_step_latency_ms,
                tool_arguments=arguments,
                tool_error=error,
                passages=audit_passages(
                    touched_chunks, kept_chunk_ids=chunk_ids_of(touched_chunks), previous_ranks={}
                ),
            ),
        )

    def record_enrichment(self, outcome: EnrichmentOutcome, *, route_widened: bool) -> None:
        for enrichment_step in outcome.steps:
            self.measured_step(
                f"enrich.{enrichment_step.technique}",
                {
                    "search_queries": list(enrichment_step.search_queries),
                    "root_folders": list(enrichment_step.root_folders),
                },
                latency_ms=enrichment_step.latency_ms,
            )
            self.add_usage(enrichment_step.usage)
        self._enrichment = EnrichmentSummary.of(outcome, route_widened=route_widened)
        self._audit.extend(enrichment_stages(outcome, route_widened=route_widened))

    @property
    def enrichment(self) -> EnrichmentSummary | None:
        return self._enrichment

    @property
    def fallbacks(self) -> tuple[str, ...]:
        return tuple(self._fallbacks)

    @property
    def steps(self) -> tuple[TraceStep, ...]:
        return tuple(self._steps)

    @property
    def last_step_latency_ms(self) -> float | None:
        return self._steps[-1].latency_ms if self._steps else None

    def audit_for(self, question: str) -> tuple[AuditStage, ...]:
        """The audit, led by the question as the search query when the run searched it first."""
        searched_the_question_first = bool(self._audit) and self._audit[0].kind in SEARCH_KINDS
        if not searched_the_question_first:
            return tuple(self._audit)
        return (query_stage(question), *self._audit)

    @property
    def audit_position(self) -> int:
        return len(self._audit)

    @property
    def token_usage(self) -> TokenUsage:
        return TokenUsage(
            prompt_tokens=self._usage.prompt_tokens,
            completion_tokens=self._usage.completion_tokens,
            cached_prompt_tokens=self._usage.cached_prompt_tokens,
            model_calls=self._usage.calls,
            cost_usd=self._usage.cost_usd,
            cost_is_estimated=self._usage.cost_is_estimated,
        )

    def elapsed_ms(self) -> float:
        return _rounded_milliseconds(perf_counter() - self._started)

    def _record_ranked_list(
        self,
        step_name: str,
        top_k: int,
        chunks: Sequence[RetrievedChunk],
        *,
        latency_ms: float | None = None,
        **extra: JsonValue,
    ) -> None:
        """A measured list ran alongside the others, so the caller moves the mark once for all."""
        detail: JsonObject = {
            **extra,
            "top_k": top_k,
            "retrieved": len(chunks),
            "chunks": candidates_payload(chunks),
        }
        if latency_ms is None:
            self.step(step_name, detail)
        else:
            self._append_measured_step(step_name, detail, latency_ms=latency_ms)

    def _record_fusion(self, details: FusionDetails, result: RetrievalResult) -> None:
        self._parallel_groups += 1
        for ranked_list in details.ranked_lists:
            self._record_ranked_list(
                f"retrieve.{ranked_list.label}",
                ranked_list.top_k,
                ranked_list.chunks,
                latency_ms=ranked_list.latency_ms,
            )
            self._audit_input_list(ranked_list.chunks, fused=result.chunks)
        self._record_fusion_step(details, result)

    def _record_enriched_search(self, details: EnrichmentDetails, result: RetrievalResult) -> None:
        self.record_enrichment(details.outcome, route_widened=details.route_widened)
        if details.fusion is None:
            self._record_single_search(details, result)
            return
        query_bases = details.query_bases or (None,) * len(details.fusion.ranked_lists)
        self._parallel_groups += 1
        for list_index, (ranked_list, query_base) in enumerate(
            zip(details.fusion.ranked_lists, query_bases, strict=True)
        ):
            self._record_query_base(query_base, list_index, query=ranked_list.label)
            self._record_ranked_list(
                f"retrieve.{details.base_retriever}:{list_index}",
                ranked_list.top_k,
                ranked_list.chunks,
                latency_ms=ranked_list.latency_ms,
                query=ranked_list.label,
            )
            self._audit_input_list(
                ranked_list.chunks, fused=result.chunks, search_queries=(ranked_list.label,)
            )
        self._record_fusion_step(details.fusion, result, lists=len(details.fusion.ranked_lists))

    def _record_query_base(
        self,
        query_base: SearchDetails | None,
        list_index: int,
        *,
        query: str,
    ) -> None:
        """The lists one search query fused on its own, before the fusion of every query."""
        match query_base:
            case FusionDetails():
                for inner_list in query_base.ranked_lists:
                    self._record_ranked_list(
                        f"retrieve.{inner_list.label}:{list_index}",
                        inner_list.top_k,
                        inner_list.chunks,
                        query=query,
                    )
            case GraphExpansionDetails():
                self.step(f"graph.seed:{list_index}", {"concepts": list(query_base.seed_paths)})
            case EntityGraphDetails():
                self._record_fact_steps(query_base, suffix=f":{list_index}")
            case None:
                pass

    def _record_single_search(self, details: EnrichmentDetails, result: RetrievalResult) -> None:
        match details.base:
            case FusionDetails():
                self._record_fusion(details.base, result)
            case GraphExpansionDetails():
                self._record_graph_expansion(details.base, result)
            case EntityGraphDetails():
                self._record_entity_graph(details.base, result)
            case None:
                self._record_ranked_list(
                    f"retrieve.{details.base_retriever}",
                    result.top_k,
                    result.chunks,
                    query=details.outcome.plan.search_queries[0],
                )
                self.audit_ranked_stage(
                    "retrieve",
                    result.candidates,
                    kept=result.chunks,
                    search_queries=details.outcome.plan.search_queries[:1],
                )

    def _record_fusion_step(
        self, details: FusionDetails, result: RetrievalResult, **extra: JsonValue
    ) -> None:
        fused = result.chunks
        smoothing_details: JsonObject = (
            {}
            if details.smoothing_constant is None
            else {"smoothing_constant": details.smoothing_constant}
        )
        weights_by_label: JsonObject = {
            ranked_list.label: ranked_list.weight
            for ranked_list in details.ranked_lists
            if ranked_list.weight is not None
        }
        weight_details: JsonObject = {"weights": weights_by_label} if weights_by_label else {}
        self._move_mark_past(
            max((ranked_list.latency_ms for ranked_list in details.ranked_lists), default=0.0)
        )
        self.measured_step(
            f"fuse.{details.method}",
            {
                **smoothing_details,
                **weight_details,
                **extra,
                "fused": len(fused),
                "chunks": chunks_payload(fused),
                "score_stats": chunk_score_stats(fused),
            },
            latency_ms=details.latency_ms,
        )
        self.audit_ranked_stage(
            "fuse", result.candidates, kept=fused, input_ranks=tuple(self._fusion_inputs)
        )

    def _record_graph_expansion(
        self, details: GraphExpansionDetails, result: RetrievalResult
    ) -> None:
        self.measured_step(
            "graph.seed",
            {"concepts": list(details.seed_paths)},
            latency_ms=details.seed_latency_ms,
        )
        self.measured_step(
            "graph.expand",
            {
                "nodes": details.expanded_nodes,
                "edges": details.links,
                "max_hops": details.max_hops,
                "neighbor_score_decay": details.neighbor_score_decay,
            },
            latency_ms=details.expansion_latency_ms,
        )
        self.step(
            "graph.rank",
            {
                "candidates": len(result.candidates),
                "selected": len(result.chunks),
                "chunks": candidates_payload(result.candidates),
            },
        )
        self.audit_ranked_stage(
            "graph",
            result.candidates,
            kept=result.chunks,
            note=f"Seeds: {', '.join(details.seed_paths)}" if details.seed_paths else None,
        )

    def _record_entity_graph(self, details: EntityGraphDetails, result: RetrievalResult) -> None:
        self._record_fact_steps(details)
        self.measured_step(
            "entity_graph.rank",
            {
                "entities": details.entities,
                "edges": details.edges,
                "used_dense_fallback": details.used_dense_fallback,
                "candidates": len(result.candidates),
                "selected": len(result.chunks),
                "chunks": candidates_payload(result.candidates),
            },
            latency_ms=details.rank_latency_ms,
        )
        self.audit_ranked_stage(
            "graph",
            result.candidates,
            kept=result.chunks,
            note=DENSE_FALLBACK_NOTE if details.used_dense_fallback else None,
        )

    def _record_fact_steps(self, details: EntityGraphDetails, *, suffix: str = "") -> None:
        """The facts before and after the filter. A suffix names one query of an enriched plan.

        The queries of a plan ran at the same time, so their steps do not move the mark.
        """
        record_step = self._append_measured_step if suffix else self.measured_step
        record_step(
            f"entity_graph.link_facts{suffix}",
            {"linked_facts": [fact.model_dump() for fact in details.linked_facts]},
            latency_ms=details.link_latency_ms,
        )
        self._audit_facts(details, kept_facts=[fact.text for fact in details.linked_facts])
        if details.filter_latency_ms is None:
            return
        record_step(
            f"entity_graph.filter_facts{suffix}",
            {"kept_facts": list(details.kept_facts), "model": details.filter_model},
            latency_ms=details.filter_latency_ms,
        )
        self._audit_facts(
            details,
            kept_facts=details.kept_facts,
            model=details.filter_model,
            usage=details.filter_usage,
        )

    def _audit_facts(
        self,
        details: EntityGraphDetails,
        *,
        kept_facts: Sequence[str],
        model: str | None = None,
        usage: ModelUsage | None = None,
    ) -> None:
        self._audit.append(
            AuditStage(
                kind="facts",
                step=self._steps[-1].step,
                latency_ms=self.last_step_latency_ms,
                model=model,
                usage=usage,
                facts=tuple(
                    AuditFact(text=fact.text, score=fact.score, kept=fact.text in kept_facts)
                    for fact in details.linked_facts
                ),
            )
        )

    def audit_ranked_stage(
        self,
        kind: AuditStageKind,
        chunks: Sequence[RetrievedChunk],
        *,
        kept: Sequence[RetrievedChunk],
        dropped: tuple[AuditDrop, ...] = (),
        search_queries: tuple[str, ...] = (),
        note: str | None = None,
        model: str | None = None,
        usage: ModelUsage | None = None,
        input_ranks: tuple[tuple[str, dict[str, int]], ...] = (),
    ) -> None:
        """Audits the trace step just recorded; its ranks become the previous ranks of the next."""
        passages = audit_passages(
            chunks,
            kept_chunk_ids=chunk_ids_of(kept),
            previous_ranks=self._ranks_before,
            input_ranks=input_ranks,
        )
        self._audit.append(
            AuditStage(
                kind=kind,
                step=self._steps[-1].step,
                latency_ms=self.last_step_latency_ms,
                model=model,
                usage=usage if usage is not None and (usage.calls or usage.used_tokens) else None,
                search_queries=search_queries,
                passages=passages,
                dropped=dropped,
                note=note,
            )
        )
        self._ranks_before = ranks_of(passages)

    def _audit_input_list(
        self,
        chunks: Sequence[RetrievedChunk],
        *,
        fused: Sequence[RetrievedChunk],
        search_queries: tuple[str, ...] = (),
    ) -> None:
        """Audits one list of a fusion; the lists of one fusion share a parallel group."""
        passages = audit_passages(chunks, kept_chunk_ids=chunk_ids_of(fused), previous_ranks={})
        step = self._steps[-1].step
        self._audit.append(
            AuditStage(
                kind="retrieve",
                step=step,
                latency_ms=self.last_step_latency_ms,
                parallel_group=self._parallel_groups,
                search_queries=search_queries,
                passages=passages,
            )
        )
        self._fusion_inputs.append((step, ranks_of(passages)))

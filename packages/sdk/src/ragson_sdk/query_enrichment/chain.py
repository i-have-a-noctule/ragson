from collections.abc import Sequence
from time import perf_counter

from ragson_sdk.core.latency import elapsed_milliseconds_since
from ragson_sdk.core.schemas import summed_usage
from ragson_sdk.query_enrichment.base import QueryEnricher
from ragson_sdk.query_enrichment.schemas import (
    ENRICHMENT_ORDER,
    EnrichmentOutcome,
    EnrichmentRequest,
    EnrichmentStep,
    EnrichmentTechnique,
    QueryPlan,
)


def _position_in_order(enricher: QueryEnricher) -> int:
    return ENRICHMENT_ORDER.index(enricher.name)


class QueryEnrichmentChain:
    """Runs the enrichers in ENRICHMENT_ORDER; each one reads the plan of the one before."""

    def __init__(self, *, enrichers: Sequence[QueryEnricher]) -> None:
        self._enrichers = tuple(sorted(enrichers, key=_position_in_order))

    @property
    def techniques(self) -> tuple[EnrichmentTechnique, ...]:
        return tuple(enricher.name for enricher in self._enrichers)

    async def run(
        self, *, question: str, available_root_folders: tuple[str, ...]
    ) -> EnrichmentOutcome:
        plan = QueryPlan(question=question, search_queries=(question,))
        steps: list[EnrichmentStep] = []
        for enricher in self._enrichers:
            started = perf_counter()
            result = await enricher.enrich(
                EnrichmentRequest(plan=plan, available_root_folders=available_root_folders)
            )
            plan = result.plan
            steps.append(
                EnrichmentStep(
                    technique=enricher.name,
                    search_queries=plan.search_queries,
                    root_folders=plan.root_folders,
                    model=enricher.model_name,
                    usage=result.usage,
                    latency_ms=elapsed_milliseconds_since(started),
                )
            )
        return EnrichmentOutcome(
            plan=plan, steps=tuple(steps), usage=summed_usage(step.usage for step in steps)
        )

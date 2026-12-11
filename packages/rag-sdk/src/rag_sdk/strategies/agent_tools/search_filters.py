from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Self

from pydantic import ValidationInfo, model_validator

from rag_sdk.chunks.schemas import ConceptFilter, KnowledgeBaseVocabulary, RetrievedChunk
from rag_sdk.core.schemas import FrozenModel, JsonObject
from rag_sdk.knowledge.schemas import TrustTier

FILTER_DESCRIPTIONS = {
    "concept_types": "Keep passages of these document types.",
    "tags": "Keep passages that carry at least one of these tags.",
    "statuses": "Keep passages with one of these statuses.",
    "trust_tiers": "Keep passages with one of these trust tiers.",
    "root_folders": "Keep passages under one of these top-level folders.",
}
EXCLUDE_STALE_DESCRIPTION = "Leave out passages whose stale date has passed."


class SearchFilterArguments(FrozenModel):
    """The metadata filters a model may add to a search. An empty filter is no filter."""

    concept_types: tuple[str, ...] = ()
    tags: tuple[str, ...] = ()
    statuses: tuple[str, ...] = ()
    trust_tiers: tuple[TrustTier, ...] = ()
    root_folders: tuple[str, ...] = ()
    exclude_stale: bool = False

    @model_validator(mode="after")
    def names_only_known_values(self, info: ValidationInfo) -> Self:
        vocabulary = info.context
        if not isinstance(vocabulary, KnowledgeBaseVocabulary):
            return self
        known_values_by_field = vocabulary.values_by_field()
        for field_name, requested_values in self.values_by_field().items():
            known_values = known_values_by_field[field_name]
            unknown_values = sorted(set(requested_values) - set(known_values))
            if unknown_values:
                known_text = ", ".join(known_values) or "none"
                raise ValueError(
                    f"unknown {field_name}: {', '.join(unknown_values)}; known values: {known_text}"
                )
        return self

    def values_by_field(self) -> dict[str, tuple[str, ...]]:
        return {
            "concept_types": self.concept_types,
            "tags": self.tags,
            "statuses": self.statuses,
            "trust_tiers": self.trust_tiers,
            "root_folders": self.root_folders,
        }

    def concept_filter(self) -> ConceptFilter | None:
        filters_anything = bool(
            self.concept_types
            or self.tags
            or self.statuses
            or self.trust_tiers
            or self.root_folders
            or self.exclude_stale
        )
        if not filters_anything:
            return None
        return ConceptFilter(
            concept_types=self.concept_types,
            tags=self.tags,
            statuses=self.statuses,
            trust_tiers=self.trust_tiers,
            root_folders=self.root_folders,
            exclude_stale=self.exclude_stale,
        )


def search_filters_schema(vocabulary: KnowledgeBaseVocabulary) -> JsonObject:
    """The JSON schema of the filters, listing only the values the knowledge base holds."""
    known_values_by_field = vocabulary.values_by_field()
    properties: JsonObject = {
        field_name: {
            "type": "array",
            "items": {"type": "string", "enum": list(known_values_by_field[field_name])},
            "description": description,
        }
        for field_name, description in FILTER_DESCRIPTIONS.items()
        if known_values_by_field[field_name]
    }
    properties["exclude_stale"] = {"type": "boolean", "description": EXCLUDE_STALE_DESCRIPTION}
    return {
        "type": "object",
        "description": "Optional metadata filters. Use one only when the question names it.",
        "properties": properties,
    }


def request_filter(
    requested: ConceptFilter | None, run_filter: ConceptFilter | None
) -> ConceptFilter | None:
    """The filter the search sends to the stores: the model's, else the filter of the run."""
    return requested or run_filter


def within_run_filter(
    chunks: Sequence[RetrievedChunk],
    *,
    requested: ConceptFilter | None,
    run_filter: ConceptFilter | None,
) -> tuple[RetrievedChunk, ...]:
    """When the model filters too, the filter of the run still applies: both must match."""
    if requested is None or run_filter is None:
        return tuple(chunks)
    now = datetime.now(UTC)
    return tuple(chunk for chunk in chunks if run_filter.matches(chunk, now=now))

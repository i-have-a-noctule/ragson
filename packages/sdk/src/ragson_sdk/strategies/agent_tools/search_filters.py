from dataclasses import dataclass
from typing import Self

from pydantic import ValidationInfo, model_validator

from ragson_sdk.chunks.schemas import ConceptFilter, KnowledgeBaseVocabulary
from ragson_sdk.core.schemas import FrozenModel, JsonObject
from ragson_sdk.knowledge.schemas import TrustTier

FILTER_DESCRIPTIONS = {
    "concept_types": "Keep passages of these document types.",
    "tags": "Keep passages that carry at least one of these tags.",
    "statuses": "Keep passages with one of these statuses.",
    "trust_tiers": "Keep passages with one of these trust tiers.",
    "root_folders": "Keep passages under one of these top-level folders.",
}
EXCLUDE_STALE_DESCRIPTION = "Leave out passages whose stale date has passed."
# A knowledge base can hold thousands of tags; past this many, the schema names no values.
MAXIMUM_SCHEMA_VALUES = 40
VALUE_SEPARATOR = ", "


def known_values_text(known_values: tuple[str, ...]) -> str:
    """The known values, at most MAXIMUM_SCHEMA_VALUES of them, with a count of the rest."""
    if not known_values:
        return "none"
    shown_text = VALUE_SEPARATOR.join(known_values[:MAXIMUM_SCHEMA_VALUES])
    hidden_count = len(known_values) - MAXIMUM_SCHEMA_VALUES
    return f"{shown_text} and {hidden_count} more" if hidden_count > 0 else shown_text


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
                unknown_text = VALUE_SEPARATOR.join(unknown_values[:MAXIMUM_SCHEMA_VALUES])
                raise ValueError(
                    f"unknown {field_name}: {unknown_text}; "
                    f"known values: {known_values_text(known_values)}"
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
        filters_anything = self.exclude_stale or any(self.values_by_field().values())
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
        field_name: _filter_schema(known_values_by_field[field_name], description)
        for field_name, description in FILTER_DESCRIPTIONS.items()
        if known_values_by_field[field_name]
    }
    properties["exclude_stale"] = {"type": "boolean", "description": EXCLUDE_STALE_DESCRIPTION}
    return {
        "type": "object",
        "description": "Optional metadata filters. Use one only when the question names it.",
        "properties": properties,
    }


def _filter_schema(known_values: tuple[str, ...], description: str) -> JsonObject:
    """An enum of the known values; past the limit, a string whose description names some."""
    if len(known_values) <= MAXIMUM_SCHEMA_VALUES:
        return {
            "type": "array",
            "items": {"type": "string", "enum": list(known_values)},
            "description": description,
        }
    return {
        "type": "array",
        "items": {"type": "string"},
        "description": f"{description} Known values include: {known_values_text(known_values)}.",
    }


@dataclass(frozen=True, slots=True)
class SearchScope:
    """The filter of a search; no search at all when the two filters exclude each other."""

    concept_filter: ConceptFilter | None
    matches_nothing: bool = False


def search_scope(requested: ConceptFilter | None, run_filter: ConceptFilter | None) -> SearchScope:
    """Both filters apply: each field keeps the values both allow (tags too, a strict reading)."""
    if requested is None or run_filter is None:
        return SearchScope(concept_filter=requested or run_filter)
    narrowed_fields = {
        "concept_types": _narrowed(requested.concept_types, run_filter.concept_types),
        "tags": _narrowed(requested.tags, run_filter.tags),
        "statuses": _narrowed(requested.statuses, run_filter.statuses),
        "trust_tiers": _narrowed(requested.trust_tiers, run_filter.trust_tiers),
        "root_folders": _narrowed(requested.root_folders, run_filter.root_folders),
    }
    if any(values is None for values in narrowed_fields.values()):
        return SearchScope(concept_filter=None, matches_nothing=True)
    return SearchScope(
        concept_filter=ConceptFilter.model_validate(
            {
                **narrowed_fields,
                "exclude_stale": requested.exclude_stale or run_filter.exclude_stale,
            }
        )
    )


def _narrowed[Value: str](
    requested: tuple[Value, ...], allowed: tuple[Value, ...]
) -> tuple[Value, ...] | None:
    """The values both allow; an empty side allows every value; None when nothing is left."""
    if not requested or not allowed:
        return requested or allowed
    kept = tuple(value for value in requested if value in allowed)
    return kept or None

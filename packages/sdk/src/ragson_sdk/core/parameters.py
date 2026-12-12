from collections.abc import Mapping, Sequence
from typing import Literal

from pydantic import BaseModel, JsonValue
from pydantic.config import JsonDict

from ragson_sdk.core.schemas import FrozenModel

ParameterType = Literal["integer", "number", "boolean", "choice"]
ParameterValue = int | float | bool | str

JSON_SCHEMA_FIELD_NAMES: Mapping[str, str] = {"exclusiveMinimum": "exclusive_minimum"}
ENUM_SCHEMA_FIELDS = frozenset({"$ref", "enum"})
CHOICE_PARAMETER_TYPE: ParameterType = "choice"


class ParameterSource(FrozenModel):
    label: str
    url: str


class ParameterOption(FrozenModel):
    value: str
    label: str
    description: str


class ParameterCondition(FrozenModel):
    """A parameter applies only while another parameter of the same strategy has this value."""

    parameter: str
    equals: ParameterValue


class ParameterSpec(FrozenModel):
    name: str
    title: str
    description: str
    type: ParameterType
    default: ParameterValue
    minimum: float | None = None
    maximum: float | None = None
    exclusive_minimum: float | None = None
    at_least_parameter: str | None = None
    recommended_range: str
    sources: list[ParameterSource]
    options: tuple[ParameterOption, ...] = ()
    shown_when: ParameterCondition | None = None


def parameter_guidance(
    *,
    recommended_range: str,
    sources: tuple[ParameterSource, ...],
    at_least_parameter: str | None = None,
    shown_when: ParameterCondition | None = None,
) -> JsonDict:
    guidance: JsonDict = {
        "recommended_range": recommended_range,
        "sources": [source.model_dump() for source in sources],
    }
    if at_least_parameter is not None:
        guidance["at_least_parameter"] = at_least_parameter
    if shown_when is not None:
        guidance["shown_when"] = shown_when.model_dump()
    return guidance


def choice_guidance(
    *,
    options: Sequence[ParameterOption],
    recommended_range: str,
    sources: tuple[ParameterSource, ...],
) -> JsonDict:
    return {
        **parameter_guidance(recommended_range=recommended_range, sources=sources),
        "options": [option.model_dump() for option in options],
    }


def _describe_parameter(
    name: str, property_schema: Mapping[str, JsonValue], field_title: str | None
) -> ParameterSpec:
    is_choice = not ENUM_SCHEMA_FIELDS.isdisjoint(property_schema)
    spec_fields: dict[str, JsonValue] = {
        JSON_SCHEMA_FIELD_NAMES.get(schema_key, schema_key): schema_value
        for schema_key, schema_value in property_schema.items()
        if schema_key not in ENUM_SCHEMA_FIELDS
    }
    if is_choice:
        spec_fields["type"] = CHOICE_PARAMETER_TYPE
        spec_fields["title"] = field_title  # pydantic drops the title of a $ref field
    return ParameterSpec.model_validate({**spec_fields, "name": name})


def describe_parameters(
    model_class: type[BaseModel], *, excluded_fields: frozenset[str] = frozenset()
) -> list[ParameterSpec]:
    property_schemas: dict[str, dict[str, JsonValue]] = model_class.model_json_schema()[
        "properties"
    ]
    return [
        _describe_parameter(name, property_schema, model_class.model_fields[name].title)
        for name, property_schema in property_schemas.items()
        if name not in excluded_fields
    ]

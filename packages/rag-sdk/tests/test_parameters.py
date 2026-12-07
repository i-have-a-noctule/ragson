from enum import StrEnum

from pydantic import Field

from rag_sdk.core.parameters import (
    ParameterOption,
    ParameterSource,
    choice_guidance,
    describe_parameters,
    parameter_guidance,
)
from rag_sdk.core.schemas import FrozenModel

SOURCE = ParameterSource(label="Reference", url="https://example.com")
OPTIONS = (
    ParameterOption(value="plain", label="Plain", description="The usual way."),
    ParameterOption(value="fancy", label="Fancy", description="The other way."),
)


class Style(StrEnum):
    PLAIN = "plain"
    FANCY = "fancy"


class TunedThing(FrozenModel):
    depth: float = Field(
        default=0.5,
        gt=0,
        le=1,
        title="Depth",
        description="How deep.",
        json_schema_extra=parameter_guidance(recommended_range="0.5", sources=(SOURCE,)),
    )
    style: Style = Field(
        default=Style.PLAIN,
        title="Style",
        description="Which way.",
        json_schema_extra=choice_guidance(
            options=OPTIONS, recommended_range="Plain", sources=(SOURCE,)
        ),
    )


def test_a_bounded_number_keeps_its_bounds():
    depth, _style = describe_parameters(TunedThing)

    assert depth.type == "number"
    assert depth.exclusive_minimum == 0
    assert depth.maximum == 1
    assert depth.options == ()


def test_an_enum_field_becomes_a_choice_with_its_options():
    _depth, style = describe_parameters(TunedThing)

    assert style.type == "choice"
    assert style.default == "plain"
    assert style.options == OPTIONS
    assert style.sources == [SOURCE]

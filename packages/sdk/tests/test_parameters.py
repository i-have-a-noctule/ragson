from enum import StrEnum

import pytest
from pydantic import Field, ValidationError

from ragson_sdk.core.parameters import (
    ParameterCondition,
    ParameterOption,
    ParameterSource,
    choice_guidance,
    describe_parameters,
    parameter_guidance,
)
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.strategies.catalog import ALL_STRATEGY_REQUIREMENTS, strategy_catalog
from ragson_sdk.strategies.schemas import AgenticParameters, HybridBM25RerankParameters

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


def test_only_max_searches_waits_for_the_search_tool_delivery():
    for entry in strategy_catalog(
        satisfied_requirements=ALL_STRATEGY_REQUIREMENTS, requirement_reasons={}
    ):
        conditional = {
            spec.name: spec.shown_when for spec in entry.parameters if spec.shown_when is not None
        }
        if entry.strategy == "agentic":
            assert conditional == {}
            continue
        assert conditional == {
            "max_searches": ParameterCondition(parameter="context_delivery", equals="search_tool")
        }


def test_a_list_depth_is_zero_or_covers_the_answer():
    assert HybridBM25RerankParameters(top_k=5).vector_candidate_count == 0
    assert (
        HybridBM25RerankParameters(top_k=5, lexical_candidate_count=5).lexical_candidate_count == 5
    )
    with pytest.raises(ValidationError, match="vector_candidate_count must be 0 or at least top_k"):
        HybridBM25RerankParameters(top_k=5, vector_candidate_count=4)
    with pytest.raises(ValidationError, match="at least search_result_count"):
        AgenticParameters(search_result_count=5, lexical_candidate_count=2)

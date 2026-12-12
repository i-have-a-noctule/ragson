import json
import re

from pydantic import JsonValue

from ragson_agent.mcp.errors import InvalidSweepError
from ragson_agent.mcp.schemas.experiments import (
    CONTENDER_ID_MAXIMUM_LENGTH,
    ContenderInput,
    ExperimentInput,
    SweepInput,
)

QUERY_ENRICHMENT_PREFIX = "query_enrichment"
ENRICHMENT_PARAMETER_PARTS = 3
NOT_AN_IDENTIFIER_CHARACTER = re.compile(r"[^A-Za-z0-9_-]+")


def swept_experiment(experiment: ExperimentInput, sweep: SweepInput) -> ExperimentInput:
    """The experiment with its one baseline contender replaced by one contender per value."""
    if len(experiment.contenders) != 1:
        raise InvalidSweepError(
            parameter=sweep.parameter,
            reason="a sweep starts from exactly one baseline contender in experiment.contenders",
        )
    return experiment.model_copy(
        update={
            "contenders": sweep_contenders(experiment.contenders[0], sweep.parameter, sweep.values),
            "baseline_contender_id": None,
        }
    )


def sweep_contenders(
    baseline: ContenderInput, parameter: str, sweep_values: list[JsonValue]
) -> list[ContenderInput]:
    if len({_value_label(sweep_value) for sweep_value in sweep_values}) != len(sweep_values):
        raise InvalidSweepError(parameter=parameter, reason="every value must differ")
    return [
        _contender_with(baseline, parameter, sweep_value, position)
        for position, sweep_value in enumerate(sweep_values, start=1)
    ]


def _contender_with(
    baseline: ContenderInput, parameter: str, sweep_value: JsonValue, position: int
) -> ContenderInput:
    label = f"{parameter} = {_value_label(sweep_value)}"
    contender_id = NOT_AN_IDENTIFIER_CHARACTER.sub("-", f"{parameter}-{position}")
    changes: dict[str, object] = {
        "contender_id": contender_id[-CONTENDER_ID_MAXIMUM_LENGTH:],
        "name": label,
    }
    if parameter.startswith(f"{QUERY_ENRICHMENT_PREFIX}."):
        changes["query_enrichment"] = _enrichment_with(baseline, parameter, sweep_value)
    else:
        changes["parameters"] = {**baseline.parameters, parameter: sweep_value}
    return baseline.model_copy(update=changes)


def _enrichment_with(
    baseline: ContenderInput, parameter: str, sweep_value: JsonValue
) -> dict[str, dict[str, JsonValue]]:
    parts = parameter.split(".")
    if len(parts) != ENRICHMENT_PARAMETER_PARTS:
        raise InvalidSweepError(
            parameter=parameter, reason="use query_enrichment.<technique>.<setting>"
        )
    _, technique, setting = parts
    settings = {**baseline.query_enrichment.get(technique, {}), setting: sweep_value}
    return {**baseline.query_enrichment, technique: settings}


def _value_label(sweep_value: JsonValue) -> str:
    return sweep_value if isinstance(sweep_value, str) else json.dumps(sweep_value)

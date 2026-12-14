from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.strategies.schemas import (
    TEMPERATURE_PARAMETER_NAMES,
    StrategyParameterCatalog,
    StrategyParameters,
    StrategyParameterSet,
)
from ragson_server.application.providers.schemas import DefaultTemperatures
from ragson_server.application.strategies.schemas import StrategyComponents


def _with_unset_temperatures(
    parameters: StrategyParameters, defaults: DefaultTemperatures
) -> StrategyParameters:
    saved_defaults = defaults.model_dump()
    unset_temperatures = {
        name: saved_defaults[name]
        for name in TEMPERATURE_PARAMETER_NAMES
        if name in type(parameters).model_fields and name not in parameters.model_fields_set
    }
    return parameters.model_copy(update=unset_temperatures)


def with_default_temperatures(
    parameter_set: StrategyParameterSet, defaults: DefaultTemperatures
) -> StrategyParameterSet:
    """Fills each temperature the request did not set with the saved default.

    A value the request set, 0 included, stays: the stored contender then always holds the
    numbers it ran with, and a later change of the defaults never rewrites it.
    """
    return StrategyParameterSet.model_validate(
        {
            strategy: _with_unset_temperatures(parameters, defaults)
            for strategy, parameters in parameter_set.root.items()
        }
    )


def applied_temperatures(
    parameters: StrategyParameters, components: StrategyComponents
) -> dict[str, float | None]:
    """The temperature each model step of a contender uses; None when its model refuses one."""
    models_by_temperature: dict[str, LanguageModel] = {
        "answer_temperature": components.language_model,
        "agent_turn_temperature": components.language_model,
        "enrichment_temperature": components.enrichment_language_model,
        "judge_temperature": components.judge_language_model,
    }
    parameter_values = parameters.model_dump()
    return {
        name: parameter_values[name] if models_by_temperature[name].accepts_temperature else None
        for name in TEMPERATURE_PARAMETER_NAMES
        if name in parameter_values
    }


def catalog_with_default_temperatures(
    catalog: list[StrategyParameterCatalog], defaults: DefaultTemperatures
) -> list[StrategyParameterCatalog]:
    """The catalog with the saved default temperatures, so a new contender starts from them."""
    saved_defaults = defaults.model_dump()
    return [
        entry.model_copy(
            update={
                "parameters": [
                    spec.model_copy(update={"default": saved_defaults[spec.name]})
                    if spec.name in saved_defaults
                    else spec
                    for spec in entry.parameters
                ]
            }
        )
        for entry in catalog
    ]

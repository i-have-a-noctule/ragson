import json

from pydantic import BaseModel, ConfigDict, JsonValue, TypeAdapter
from sqlalchemy import Connection, select, update

from ragson_sdk.strategies.schemas import JustGrepParameters
from ragson_server.infrastructure.app_database.sql.tables import EXPERIMENT_RUNS, EXPERIMENTS

OLD_STRATEGY = "agentic"
NEW_STRATEGY = "just_grep"
OLD_LABEL = "Agentic"
NEW_LABEL = "Just grep"
STRATEGY_KEY = "strategy"
STRATEGY_LIST_KEY = "strategies"
PARAMETERS_KEY = "parameters"
NAME_KEY = "name"
OLD_VALUE_PATTERN = f'%"{OLD_STRATEGY}"%'

json_adapter: TypeAdapter[JsonValue] = TypeAdapter(JsonValue)
text_list_adapter: TypeAdapter[list[str]] = TypeAdapter(list[str])


class SavedContender(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    strategy: str


class SavedExperiment(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    contenders: tuple[SavedContender, ...] = ()


def _kept_parameters(parameters: JsonValue) -> JsonValue:
    """The old search settings go: Just grep has no field for them and refuses unknown ones."""
    if not isinstance(parameters, dict):
        return parameters
    return {
        name: value for name, value in parameters.items() if name in JustGrepParameters.model_fields
    }


def _renamed_strategy(strategy: JsonValue) -> JsonValue:
    return NEW_STRATEGY if strategy == OLD_STRATEGY else strategy


def _renamed_parameters(parameters: dict[str, JsonValue]) -> dict[str, JsonValue]:
    return {
        NEW_STRATEGY if name == OLD_STRATEGY else name: (
            _kept_parameters(value) if name == OLD_STRATEGY else value
        )
        for name, value in parameters.items()
    }


def _renamed_entry(key: str, value: JsonValue, *, is_old_strategy: bool) -> JsonValue:
    if key == STRATEGY_KEY:
        return _renamed_strategy(value)
    if key == STRATEGY_LIST_KEY and isinstance(value, list):
        return [_renamed_strategy(item) for item in value]
    if key == PARAMETERS_KEY and isinstance(value, dict):
        return _renamed_parameters(value)
    if key == NAME_KEY and is_old_strategy and isinstance(value, str):
        return value.replace(OLD_LABEL, NEW_LABEL)
    return renamed(value)


def renamed(node: JsonValue) -> JsonValue:
    """Reads the keys, never the text: `parser_model: agentic` is a LlamaParse tier and stays."""
    if isinstance(node, list):
        return [renamed(item) for item in node]
    if isinstance(node, dict):
        is_old_strategy = node.get(STRATEGY_KEY) == OLD_STRATEGY
        return {
            key: _renamed_entry(key, value, is_old_strategy=is_old_strategy)
            for key, value in node.items()
        }
    return node


def _renamed_strategies(saved_strategies: str) -> str:
    strategies = text_list_adapter.validate_json(saved_strategies)
    return json.dumps([_renamed_strategy(strategy) for strategy in strategies])


def _renamed_contender_names(payload: str, saved_names: str | None) -> str | None:
    if saved_names is None:
        return None
    names = text_list_adapter.validate_json(saved_names)
    contenders = SavedExperiment.model_validate_json(payload).contenders
    if len(names) != len(contenders):
        return saved_names
    return json.dumps(
        [
            name.replace(OLD_LABEL, NEW_LABEL) if contender.strategy == OLD_STRATEGY else name
            for name, contender in zip(names, contenders, strict=True)
        ]
    )


def rename_agentic_in_experiments(connection: Connection) -> int:
    """One row at a time: a saved experiment can hold many megabytes of answers."""
    experiment_ids = connection.scalars(
        select(EXPERIMENTS.c.experiment_id).where(
            EXPERIMENTS.c.payload.like(OLD_VALUE_PATTERN)
            | EXPERIMENTS.c.strategies.like(OLD_VALUE_PATTERN)
        )
    ).all()
    return sum(_rename_experiment(connection, experiment_id) for experiment_id in experiment_ids)


def _rename_experiment(connection: Connection, experiment_id: str) -> bool:
    is_row = EXPERIMENTS.c.experiment_id == experiment_id
    row = connection.execute(select(EXPERIMENTS).where(is_row)).mappings().one()
    saved = json_adapter.validate_json(row["payload"])
    payload = renamed(saved)
    strategies = _renamed_strategies(row["strategies"])
    is_unchanged = payload == saved and strategies == row["strategies"]
    if is_unchanged:
        return False
    connection.execute(
        update(EXPERIMENTS)
        .where(is_row)
        .values(
            payload=json_adapter.dump_json(payload).decode(),
            strategies=strategies,
            contender_names=_renamed_contender_names(row["payload"], row["contender_names"]),
        )
    )
    _rename_runs(connection, experiment_id)
    return True


def _rename_runs(connection: Connection, experiment_id: str) -> None:
    runs = EXPERIMENT_RUNS.c
    positions = connection.execute(
        select(runs.case_position, runs.run_position).where(
            runs.experiment_id == experiment_id, runs.payload.like(OLD_VALUE_PATTERN)
        )
    ).all()
    for case_position, run_position in positions:
        is_run = (
            (runs.experiment_id == experiment_id)
            & (runs.case_position == case_position)
            & (runs.run_position == run_position)
        )
        saved = json_adapter.validate_json(
            connection.scalars(select(runs.payload).where(is_run)).one()
        )
        connection.execute(
            update(EXPERIMENT_RUNS)
            .where(is_run)
            .values(payload=json_adapter.dump_json(renamed(saved)).decode())
        )

import re
import shutil
from pathlib import Path

import pytest

from ragson_cli.settings import AgentSettings

ENV_EXAMPLE = Path(__file__).parents[3] / ".env.example"
PREFIX = "RAGSON_"


def example_variables() -> set[str]:
    return set(re.findall(r"^([A-Z][A-Z0-9_]*)=", ENV_EXAMPLE.read_text("utf-8"), re.MULTILINE))


def settings_variables() -> set[str]:
    return {
        str(field.validation_alias or f"{PREFIX}{field_name.upper()}")
        for field_name, field in AgentSettings.model_fields.items()
    }


def test_the_example_lists_every_variable_of_the_cli_and_no_other() -> None:
    assert settings_variables() <= example_variables()
    assert {name for name in example_variables() if name.startswith(PREFIX)} <= settings_variables()


def test_empty_values_change_no_setting(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.chdir(tmp_path)
    for variable in settings_variables():
        monkeypatch.delenv(variable, raising=False)
    defaults = AgentSettings()

    shutil.copy(ENV_EXAMPLE, tmp_path / ".env")

    assert AgentSettings() == defaults

    for variable in settings_variables():
        monkeypatch.setenv(variable, "")

    assert AgentSettings() == defaults

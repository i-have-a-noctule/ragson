import pytest
from structlog.testing import capture_logs

from ragson_server.application.execution import warm_up
from ragson_server.application.execution.warm_up import warm_up_heavy_imports


def test_the_warm_up_imports_the_heavy_modules(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(warm_up, "HEAVY_MODULES", ("json",))

    with capture_logs() as logs:
        warm_up_heavy_imports()

    assert [log["event"] for log in logs] == ["heavy_imports_warmed"]


def test_a_missing_package_is_logged_and_skipped(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(warm_up, "HEAVY_MODULES", ("a_missing_package",))

    with capture_logs() as logs:
        warm_up_heavy_imports()

    skipped = [log["library"] for log in logs if log["event"] == "heavy_import_skipped"]
    assert skipped == ["a_missing_package"]

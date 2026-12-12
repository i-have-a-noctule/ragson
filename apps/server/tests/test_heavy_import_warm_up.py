import importlib.util

import pytest
from structlog.testing import capture_logs

from ragson_sdk.testing.evaluation import FakeHallucinationDetector
from ragson_server.application.execution.warm_up import warm_up_heavy_imports


class RecordingDetectorFactory:
    def __init__(self) -> None:
        self.calls = 0

    def __call__(self) -> FakeHallucinationDetector:
        self.calls += 1
        return FakeHallucinationDetector()


def missing_package_detector() -> FakeHallucinationDetector:
    raise ImportError("No module named 'lettucedetect'")


def test_the_warm_up_builds_the_hallucination_detector_once(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(importlib.util, "find_spec", lambda _name: None)
    detector_factory = RecordingDetectorFactory()

    with capture_logs() as logs:
        warm_up_heavy_imports(detector_factory)

    assert detector_factory.calls == 1
    assert any(log["event"] == "heavy_imports_warmed" for log in logs)


def test_a_missing_package_is_logged_and_skipped(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(importlib.util, "find_spec", lambda _name: None)

    with capture_logs() as logs:
        warm_up_heavy_imports(missing_package_detector)

    skipped = [log["library"] for log in logs if log["event"] == "heavy_import_skipped"]
    assert skipped == ["lettucedetect", "sentence_transformers"]

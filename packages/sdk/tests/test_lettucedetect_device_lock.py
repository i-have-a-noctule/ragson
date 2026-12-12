import threading
import time
from typing import override

import pytest

from ragson_sdk.evaluation.schemas import HallucinationDetectionRequest

hallucination_detector = pytest.importorskip(
    "ragson_sdk.integrations.lettucedetect.hallucination_detector"
)


class OverlapCountingModel:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._in_flight = 0
        self.peak_in_flight = 0

    def predict(self, **_arguments: object) -> list[dict[str, object]]:
        with self._lock:
            self._in_flight += 1
            self.peak_in_flight = max(self.peak_in_flight, self._in_flight)
        time.sleep(0.05)
        with self._lock:
            self._in_flight -= 1
        return []


class CountingDetector(hallucination_detector.LettuceDetectHallucinationDetector):
    def __init__(self, model: OverlapCountingModel) -> None:
        self._counting_model = model
        super().__init__(model_name="fake-detector")

    @override
    def _load_model(self) -> OverlapCountingModel:
        return self._counting_model


def test_parallel_detections_never_share_the_torch_device():
    model = OverlapCountingModel()
    detector = CountingDetector(model)
    request = HallucinationDetectionRequest(question="q", answer="a", context_texts=("context",))

    threads = [threading.Thread(target=detector.detect, args=(request,)) for _ in range(4)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert model.peak_in_flight == 1

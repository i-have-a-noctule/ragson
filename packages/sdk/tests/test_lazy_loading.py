import threading

from ragson_sdk.core.lazy_loading import LazyLoadedModel, release_idle_models

LONG_IDLE_SECONDS = 60.0


class Weights:
    pass


def test_only_a_model_that_was_idle_long_enough_is_released():
    model = LazyLoadedModel(load=Weights)
    first_weights = model.get()

    release_idle_models(LONG_IDLE_SECONDS)
    assert model.get() is first_weights

    assert release_idle_models(0) >= 1
    assert not model.is_loaded
    assert model.get() is not first_weights


def test_a_model_that_never_loaded_is_not_counted():
    model = LazyLoadedModel(load=Weights)

    assert not model.release_if_idle(0)


def test_a_release_does_not_wait_for_a_load_in_progress():
    load_started = threading.Event()
    load_may_finish = threading.Event()

    def slow_load() -> Weights:
        load_started.set()
        load_may_finish.wait(timeout=5)
        return Weights()

    model = LazyLoadedModel(load=slow_load)
    loading = threading.Thread(target=model.get)
    loading.start()
    load_started.wait(timeout=5)

    is_released = model.release_if_idle(0)
    load_may_finish.set()
    loading.join(timeout=5)

    assert not is_released
    assert model.is_loaded

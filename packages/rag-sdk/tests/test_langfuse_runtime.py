from contextlib import contextmanager

import pytest
from typing_extensions import override

from rag_sdk.integrations.langfuse.tracing_runtime import LangfuseTracingRuntime
from rag_sdk.language_models.errors import LanguageModelRequestError
from rag_sdk.language_models.schemas import ChatMessage, CompletionRequest, CompletionResult
from rag_sdk.testing.language_models import FakeLanguageModel
from rag_sdk.tracing.handles import NoopObservationHandle
from rag_sdk.tracing.schemas import (
    GenerationRequest,
    RootObservationRequest,
    SpanRequest,
    TraceScore,
)

ROOT = RootObservationRequest(name="root")
CHILD = SpanRequest(name="child")


class _FakeObservation:
    def update(self, **kwargs) -> None:
        return None


def make_runtime(mocker, start_side_effect) -> LangfuseTracingRuntime:
    langfuse_cls = mocker.patch("rag_sdk.integrations.langfuse.tracing_runtime.Langfuse")
    propagate = mocker.patch("rag_sdk.integrations.langfuse.tracing_runtime.propagate_attributes")
    propagate.return_value.__enter__ = lambda self: None
    propagate.return_value.__exit__ = lambda self, *args: False
    langfuse_cls.return_value.start_as_current_observation.side_effect = start_side_effect
    return LangfuseTracingRuntime(
        public_key="pk-lf-test", secret_key="sk-lf-test", host="http://localhost:3001"
    )


def yielding_observation(observation):
    @contextmanager
    def start(**kwargs):
        yield observation

    return start


def test_body_exception_propagates_unchanged_through_observations(mocker):
    runtime = make_runtime(mocker, yielding_observation(_FakeObservation()))

    with (
        pytest.raises(ValueError, match="llm exploded"),
        runtime.root_observation(ROOT),
        runtime.span(CHILD),
        runtime.generation(GenerationRequest(name="gen", model="fake-chat")),
    ):
        raise ValueError("llm exploded")


def test_body_exception_survives_failing_span_teardown(mocker):
    def start(**kwargs):
        @contextmanager
        def cm():
            yield _FakeObservation()
            raise RuntimeError("langfuse unavailable during span end")

        return cm()

    runtime = make_runtime(mocker, start_side_effect=start)

    # The body's error must survive; the SDK teardown failure is demoted to a
    # warning and must neither replace it nor become "generator didn't stop".
    with pytest.raises(ValueError, match="llm exploded"), runtime.span(CHILD):
        raise ValueError("llm exploded")


def test_sdk_start_failure_yields_noop_handle_instead_of_raising(mocker):
    def broken_start(**kwargs):
        raise RuntimeError("langfuse down")

    runtime = make_runtime(mocker, start_side_effect=broken_start)

    with runtime.span(CHILD) as handle:
        assert isinstance(handle, NoopObservationHandle)
    with runtime.root_observation(ROOT) as root_handle:
        assert isinstance(root_handle, NoopObservationHandle)


class FailingLanguageModel(FakeLanguageModel):
    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        raise LanguageModelRequestError("upstream unavailable")


def test_traced_language_model_raises_sdk_error_through_tracing(mocker):
    runtime = make_runtime(mocker, yielding_observation(_FakeObservation()))
    language_model = FailingLanguageModel(tracing=runtime)

    with pytest.raises(LanguageModelRequestError, match="upstream unavailable"):
        language_model.complete(CompletionRequest(messages=(ChatMessage.user("hola"),)))


def test_root_handle_exposes_trace_id_and_scores_reach_the_client(mocker):
    observation = _FakeObservation()
    observation.trace_id = "abc123"
    runtime = make_runtime(mocker, yielding_observation(observation))

    with runtime.root_observation(ROOT) as root_handle:
        trace_id = root_handle.trace_id
    assert trace_id is not None
    runtime.score(TraceScore(trace_id=trace_id, name="evaluation.passed", value=1.0, comment="ok"))

    runtime._client.create_score.assert_called_once_with(
        trace_id="abc123", name="evaluation.passed", value=1.0, data_type="NUMERIC", comment="ok"
    )


def test_every_root_observation_starts_its_own_trace(mocker):
    runtime = make_runtime(mocker, yielding_observation(_FakeObservation()))
    runtime._client.create_trace_id.side_effect = ["a" * 32, "b" * 32]

    with runtime.root_observation(ROOT), runtime.span(CHILD):
        pass
    with runtime.root_observation(ROOT):
        pass

    calls = runtime._client.start_as_current_observation.call_args_list
    assert [call.kwargs.get("trace_context") for call in calls] == [
        {"trace_id": "a" * 32},
        None,
        {"trace_id": "b" * 32},
    ]


def test_score_failure_is_demoted_to_a_warning(mocker):
    runtime = make_runtime(mocker, yielding_observation(_FakeObservation()))
    runtime._client.create_score.side_effect = RuntimeError("langfuse down")

    runtime.score(TraceScore(trace_id="abc123", name="evaluation.passed", value=0.0))

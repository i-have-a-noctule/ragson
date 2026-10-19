from contextlib import nullcontext

from typing_extensions import override

from rag_sdk.testing.schemas import RecordedObservation
from rag_sdk.tracing.base import ObservationContext, TracingRuntime
from rag_sdk.tracing.handles import ObservationHandle
from rag_sdk.tracing.schemas import (
    GenerationRequest,
    ObservationUpdate,
    RootObservationRequest,
    SpanRequest,
    TraceScore,
)


class RecordingHandle(ObservationHandle):
    def __init__(self, observation: RecordedObservation, trace_id: str) -> None:
        self._observation = observation
        self._trace_id = trace_id

    @property
    @override
    def trace_id(self) -> str | None:
        return self._trace_id

    @override
    def _update(self, update: ObservationUpdate) -> None:
        self._observation.metadata.update(update.metadata)
        if update.output is not None:
            self._observation.output = update.output
        if update.usage is not None:
            self._observation.usage = update.usage


class RecordingTracingRuntime(TracingRuntime):
    def __init__(self) -> None:
        self.observations: list[RecordedObservation] = []
        self.scores: list[TraceScore] = []

    def _recorded(self, observation: RecordedObservation) -> ObservationContext:
        self.observations.append(observation)
        return nullcontext(RecordingHandle(observation, f"trace-{len(self.observations)}"))

    @override
    def _root_observation(self, request: RootObservationRequest) -> ObservationContext:
        return self._recorded(
            RecordedObservation(
                kind="root",
                name=request.name,
                input=request.input,
                metadata=dict(request.metadata),
                tags=request.tags,
                session_id=request.session_id,
            )
        )

    @override
    def _span(self, request: SpanRequest) -> ObservationContext:
        return self._recorded(
            RecordedObservation(
                kind="span", name=request.name, input=request.input, metadata=dict(request.metadata)
            )
        )

    @override
    def _generation(self, request: GenerationRequest) -> ObservationContext:
        return self._recorded(
            RecordedObservation(
                kind="generation",
                name=request.name,
                input=request.input,
                metadata=dict(request.metadata),
                model=request.model,
            )
        )

    @override
    def _score(self, score: TraceScore) -> None:
        self.scores.append(score)

    @override
    def _flush(self) -> None:
        return None

    @override
    def _shutdown(self) -> None:
        return None

    def named(self, name: str) -> list[RecordedObservation]:
        return [observation for observation in self.observations if observation.name == name]

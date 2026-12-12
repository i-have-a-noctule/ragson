from typing import Literal

from pydantic import Field, JsonValue

from ragson_sdk.core.schemas import FrozenModel, JsonObject

ExecutionMode = Literal["single", "batch"]


class ExecutionScope(FrozenModel):
    mode: ExecutionMode = "single"
    session_id: str | None = None


class ObservationUsage(FrozenModel):
    prompt_tokens: int = Field(default=0, ge=0)
    completion_tokens: int = Field(default=0, ge=0)
    cost_usd: float | None = None


class RootObservationRequest(FrozenModel):
    name: str
    input: JsonValue = None
    metadata: JsonObject = Field(default_factory=dict)
    tags: tuple[str, ...] = ()
    session_id: str | None = None


class SpanRequest(FrozenModel):
    name: str
    input: JsonValue = None
    metadata: JsonObject = Field(default_factory=dict)


class GenerationRequest(SpanRequest):
    model: str


class ObservationUpdate(FrozenModel):
    output: JsonValue = None
    metadata: JsonObject = Field(default_factory=dict)
    usage: ObservationUsage | None = None


class TraceScore(FrozenModel):
    trace_id: str
    name: str
    value: float
    comment: str | None = None

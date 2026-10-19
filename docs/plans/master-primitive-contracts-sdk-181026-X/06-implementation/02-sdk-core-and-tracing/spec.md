# SDK Core & Tracing Implementation

## Overview

Build `rag_sdk.core` (component bases, managed client base, shared value types, errors, ranking/score helpers, latency, logging) and turn tracing into an ABC family whose base absorbs the degrade-on-failure behaviour that today lives inside `LangfuseTracingRuntime`.

## Files to Modify/Create

- `rag_sdk/core/component.py` (new) — `Component`, `ModelBackedComponent`.
- `rag_sdk/core/managed_client.py` (new) — `ManagedClient`.
- `rag_sdk/core/schemas.py` — rewrite: keep only `DEFAULT_INDEX_ID`, `LatencyComponent`, `FrozenModel`, `Score`, `JsonObject`, `ModelUsage`, `TokenUsage`. Move `Chunk`/`RetrievedChunk` to `rag_sdk/chunks/schemas.py` (rewritten in module 05), `StrategyName`/`RAGResult`/`TraceStep` to `rag_sdk/strategies/schemas.py` (module 08). Delete the `*_METADATA_KEY` and `DEFAULT_TRUST_TIER`/`DEFAULT_CHUNK_STATUS` constants once modules 05–08 stop using them; in this module move them verbatim to `rag_sdk/chunks/schemas.py` so callers keep compiling.
- `rag_sdk/core/errors.py` (new).
- `rag_sdk/core/ranking.py` — rewrite.
- `rag_sdk/core/latency.py` — unchanged logic; re-export nothing.
- `rag_sdk/tracing/base.py` — rewrite to ABCs.
- `rag_sdk/tracing/noop.py` (new) — Noop classes moved out of `base.py`.
- `rag_sdk/tracing/schemas.py` — `UsagePayload` → `ObservationUsage` (prompt/completion naming), add request DTOs.
- `rag_sdk/tracing/errors.py` (new) — `TracingError`.
- `rag_sdk/tracing/payloads.py` — typed returns (`list[JsonObject]`).
- `rag_sdk/tracing/__init__.py` — empty (delete re-exports).
- `rag_sdk/integrations/langfuse/tracing_runtime.py` — subclass the ABCs; delete `_GuardedContext`, `_CompositeContext`, `warn_once` (moved to base).
- Every caller of `tracing.span(...)`, `.generation(...)`, `.root_observation(...)`, `.score(...)`, `observation.update(...)` — switch to request DTOs (grep `\.span(`, `\.generation(`, `\.root_observation(`, `\.score(`, `\.update(metadata=` / `\.update(output=`).
- `tests/conftest.py` `RecordingTracingRuntime`, `_RecordingHandle` — subclass the new ABCs (hooks only).

## Implementation Guidelines

### `rag_sdk/core/errors.py`

```python
class RagSdkError(Exception):
    pass


class ProviderAuthenticationError(RagSdkError):
    pass


class ScoreContractViolationError(RagSdkError):
    def __init__(self, *, component: str, chunk_id: str, score: float) -> None:
        self.component = component
        self.chunk_id = chunk_id
        self.score = score
        super().__init__(f"{component} produced score {score} for {chunk_id}; scores must be within [0, 1]")
```

### `rag_sdk/core/component.py` and `managed_client.py`

Exactly as in `03-design.md` § Base component / Managed clients. `ManagedClient.is_reachable` catches only `self.vendor_errors` (never bare `Exception`); adapters must declare the tuple (module 04). `close()` is idempotent through `_closed`.

### `rag_sdk/core/ranking.py`

```python
from collections.abc import Iterable, Sequence

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.core.errors import ScoreContractViolationError

UNIT_INTERVAL_TOLERANCE = 1e-9


def relevance_order(chunk: RetrievedChunk) -> tuple[float, str]:
    return (-chunk.score, chunk.chunk_id)


def ranked_by_relevance(chunks: Iterable[RetrievedChunk]) -> tuple[RetrievedChunk, ...]:
    return tuple(sorted(chunks, key=relevance_order))


def unit_interval(value: float) -> float:
    return min(1.0, max(0.0, value))


def ensure_unit_interval_scores(chunks: Sequence[RetrievedChunk], *, component: str) -> None:
    for chunk in chunks:
        is_outside_unit_interval = not (
            -UNIT_INTERVAL_TOLERANCE <= chunk.score <= 1.0 + UNIT_INTERVAL_TOLERANCE
        )
        if is_outside_unit_interval:
            raise ScoreContractViolationError(
                component=component, chunk_id=chunk.chunk_id, score=chunk.score
            )
```

`RetrievedChunk.score: Score` already rejects out-of-range values at construction; `ensure_unit_interval_scores` exists for results built with `model_copy(update=...)`, which skips validation. Every base class calls it before returning. Replace the duplicated lambdas `lambda chunk: (-chunk.score, chunk.chunk_id)` (hybrid_retriever.py:23, graph_retriever.py:136, llm_reranker.py:73, evidence_judge.py:97) with `relevance_order` in the modules that rewrite those files.

### `ModelUsage.plus`

```python
def plus(self, other: "ModelUsage") -> "ModelUsage":
    return ModelUsage(
        prompt_tokens=self.prompt_tokens + other.prompt_tokens,
        completion_tokens=self.completion_tokens + other.completion_tokens,
        cost_usd=_summed_cost(self, other),
    )
```

`_summed_cost` (module-level in `core/schemas.py`): returns `None` if either side has `cost_usd is None` while having used tokens, otherwise the sum of known costs (port of `domain/strategies/base.py:_accumulated_cost`).

### `rag_sdk/tracing/schemas.py`

```python
from typing import Literal

from pydantic import Field, JsonValue

from rag_sdk.core.schemas import FrozenModel, JsonObject

ExecutionMode = Literal["single", "batch"]


class ExecutionScope(FrozenModel):
    mode: ExecutionMode
    session_id: str | None = None


class ObservationUsage(FrozenModel):
    prompt_tokens: int = Field(default=0, ge=0)
    completion_tokens: int = Field(default=0, ge=0)
    cost_usd: float | None = None


class RootObservationRequest(FrozenModel):
    name: str
    input: JsonValue = None
    metadata: JsonObject = {}
    tags: tuple[str, ...] = ()
    session_id: str | None = None


class SpanRequest(FrozenModel):
    name: str
    input: JsonValue = None
    metadata: JsonObject = {}


class GenerationRequest(SpanRequest):
    model: str


class ObservationUpdate(FrozenModel):
    output: JsonValue = None
    metadata: JsonObject = {}
    usage: ObservationUsage | None = None


class TraceScore(FrozenModel):
    trace_id: str
    name: str
    value: float
    comment: str | None = None
```

`ExecutionScope` becomes a pydantic model (was a dataclass). `ObservationUsage` field names change from `input_tokens`/`output_tokens` to `prompt_tokens`/`completion_tokens`; the Langfuse adapter maps them to `usage_details={"input": ..., "output": ...}`.

### `rag_sdk/tracing/base.py`

```python
from abc import ABC, abstractmethod
from collections.abc import Iterator
from contextlib import AbstractContextManager, contextmanager
from typing import ClassVar, final

from rag_sdk.core.logging import get_logger
from rag_sdk.tracing.errors import TracingError
from rag_sdk.tracing.schemas import (
    GenerationRequest,
    ObservationUpdate,
    RootObservationRequest,
    SpanRequest,
    TraceScore,
)

logger = get_logger(__name__)


class ObservationHandle(ABC):
    @property
    @abstractmethod
    def trace_id(self) -> str | None: ...

    @final
    def update(self, update: ObservationUpdate) -> None:
        try:
            self._update(update)
        except TracingError as error:
            TracingRuntime.report_degraded("observation_update", error)

    @abstractmethod
    def _update(self, update: ObservationUpdate) -> None: ...


class TracingRuntime(ABC):
    _reported_operations: ClassVar[set[str]] = set()

    @final
    @contextmanager
    def root_observation(self, request: RootObservationRequest) -> Iterator[ObservationHandle]:
        with self._guarded(self._root_observation(request), "root_observation") as handle:
            yield handle

    @final
    @contextmanager
    def span(self, request: SpanRequest) -> Iterator[ObservationHandle]:
        with self._guarded(self._span(request), "span") as handle:
            yield handle

    @final
    @contextmanager
    def generation(self, request: GenerationRequest) -> Iterator[ObservationHandle]:
        with self._guarded(self._generation(request), "generation") as handle:
            yield handle

    @final
    def score(self, score: TraceScore) -> None:
        try:
            self._score(score)
        except TracingError as error:
            self.report_degraded("score", error)

    @final
    def flush(self) -> None:
        try:
            self._flush()
        except TracingError as error:
            self.report_degraded("flush", error)

    @final
    def shutdown(self) -> None:
        try:
            self._shutdown()
        except TracingError as error:
            self.report_degraded("shutdown", error)

    @classmethod
    def report_degraded(cls, operation: str, error: TracingError) -> None:
        if operation in cls._reported_operations:
            return
        cls._reported_operations.add(operation)
        logger.warning("tracing_degraded", operation=operation, error=str(error))

    @contextmanager
    def _guarded(
        self, observation: AbstractContextManager[ObservationHandle], operation: str
    ) -> Iterator[ObservationHandle]:
        ...

    @abstractmethod
    def _root_observation(self, request: RootObservationRequest) -> AbstractContextManager[ObservationHandle]: ...

    @abstractmethod
    def _span(self, request: SpanRequest) -> AbstractContextManager[ObservationHandle]: ...

    @abstractmethod
    def _generation(self, request: GenerationRequest) -> AbstractContextManager[ObservationHandle]: ...

    @abstractmethod
    def _score(self, score: TraceScore) -> None: ...

    @abstractmethod
    def _flush(self) -> None: ...

    @abstractmethod
    def _shutdown(self) -> None: ...
```

`_guarded` semantics (port of `langfuse_runtime.py` `_GuardedContext`, `:35`):
1. Try `observation.__enter__()`. On `TracingError`: `report_degraded(operation, error)`, yield `NoopObservationHandle()`, return.
2. Yield the handle. Exceptions raised by the caller's `with` body **must propagate unchanged**: call `observation.__exit__(type, value, traceback)` inside `try/except TracingError` (report and swallow only tracing errors raised by `__exit__`), then re-raise the caller's exception.
3. On normal exit call `observation.__exit__(None, None, None)` with the same `TracingError` guard.

Write `_guarded` as a `@contextmanager` generator using `try/except/finally` and `sys.exc_info()`-free explicit handling (`except BaseException as caller_error: ... raise`).

`shutdown` idempotence moves from `LangfuseTracingRuntime._shutdown_done` into the adapter's `_shutdown` (memory note: double-shutdown deadlock in Langfuse SDK v4 — keep the guard in the adapter, it is vendor-specific).

### `rag_sdk/tracing/noop.py`

```python
from collections.abc import Iterator
from contextlib import AbstractContextManager, contextmanager

from typing_extensions import override

from rag_sdk.tracing.base import ObservationHandle, TracingRuntime
from rag_sdk.tracing.schemas import GenerationRequest, ObservationUpdate, RootObservationRequest, SpanRequest, TraceScore


class NoopObservationHandle(ObservationHandle):
    @property
    @override
    def trace_id(self) -> str | None:
        return None

    @override
    def _update(self, update: ObservationUpdate) -> None:
        return None


@contextmanager
def _noop_observation() -> Iterator[ObservationHandle]:
    yield NoopObservationHandle()


class NoopTracingRuntime(TracingRuntime):
    @override
    def _root_observation(self, request: RootObservationRequest) -> AbstractContextManager[ObservationHandle]:
        return _noop_observation()

    @override
    def _span(self, request: SpanRequest) -> AbstractContextManager[ObservationHandle]:
        return _noop_observation()

    @override
    def _generation(self, request: GenerationRequest) -> AbstractContextManager[ObservationHandle]:
        return _noop_observation()

    @override
    def _score(self, score: TraceScore) -> None:
        return None

    @override
    def _flush(self) -> None:
        return None

    @override
    def _shutdown(self) -> None:
        return None
```

### Langfuse adapter (`rag_sdk/integrations/langfuse/tracing_runtime.py`)

- `class LangfuseTracingRuntime(TracingRuntime)`, constructor `__init__(self, *, public_key: str, secret_key: str, host: str)` (unchanged).
- `_LangfuseObservationHandle(ObservationHandle)` replaces `_LangfuseHandle`: keeps the metadata-merge behaviour (docstring contract in old `ObservationHandle`), `trace_id` reads `observation.trace_id` directly (drop `getattr`, `langfuse_runtime.py:86`), `_update` wraps SDK exceptions into `TracingError`.
- Every SDK call in hooks catches the Langfuse SDK exception types (`Exception` is acceptable **only here** if the SDK exposes no base error type — check `langfuse` package for a base exception class first; if none, catch `Exception` and re-raise as `TracingError(...) from error`; this is the escape-hatch comment site: `# langfuse SDK v4 exposes no common exception base`).
- Remove `warn_once`, `_warned`, `_GuardedContext`, `_CompositeContext`.
- Module-level `propagate_attributes`, `httpx trust_env=False` and the double-shutdown guard stay (memory: Langfuse SDK v4 gotchas).

### Call-site migration

Example (`domain/retrieval/vector_retriever.py:33`, rewritten fully in module 06; in this module only the call shape changes):

```python
with self._tracing.span(
    SpanRequest(name="retrieve.vector", input=query, metadata={"top_k": top_k, "index_id": index_id})
) as observation:
    ...
    observation.update(ObservationUpdate(metadata={"retrieved": len(chunks)}))
```

`score_metrics`/`score_reference_free_evaluation` (`domain/evaluation/service.py:178-206`) call `tracing.score(TraceScore(trace_id=..., name=..., value=..., comment=...))`.

## Dependencies

- Module 01 (paths).
- `typing-extensions` for `override` (Python 3.11 floor).

## Integration Notes

- Every later module builds families on `Component` / `ModelBackedComponent` / `ManagedClient` and imports `NoopTracingRuntime` only through `Component.__init__`.
- `rag_server.composition.get_tracing` keeps returning `NoopTracingRuntime()` when Langfuse is not configured; it no longer needs try/except around construction for SDK errors other than configuration validation.

from collections.abc import Generator
from contextlib import AbstractContextManager, ExitStack, contextmanager
from types import TracebackType

import httpx
from langfuse import Langfuse, LangfuseGeneration, LangfuseSpan, propagate_attributes
from typing_extensions import override

from rag_sdk.core.schemas import JsonObject
from rag_sdk.tracing.base import ObservationContext, TracingRuntime
from rag_sdk.tracing.errors import TracingError
from rag_sdk.tracing.handles import ObservationHandle
from rag_sdk.tracing.schemas import (
    GenerationRequest,
    ObservationUpdate,
    RootObservationRequest,
    SpanRequest,
    TraceScore,
)

LangfuseObservation = LangfuseSpan | LangfuseGeneration
NUMERIC_SCORE_TYPE = "NUMERIC"


@contextmanager
def _sdk_errors_as_tracing_errors(operation: str) -> Generator[None, None, None]:
    try:
        yield
    except TracingError:
        raise
    except Exception as error:  # langfuse SDK v4 exposes no common exception base
        raise TracingError(f"langfuse {operation} failed: {error}") from error


class _LangfuseObservationHandle(ObservationHandle):
    def __init__(self, observation: LangfuseObservation) -> None:
        self._observation = observation
        self._metadata: JsonObject = {}

    @property
    @override
    def trace_id(self) -> str | None:
        return self._observation.trace_id

    @override
    def _update(self, update: ObservationUpdate) -> None:
        self._metadata.update(update.metadata)
        usage = update.usage
        with _sdk_errors_as_tracing_errors("observation update"):
            self._observation.update(
                metadata=dict(self._metadata),
                output=update.output,
                usage_details=(
                    {"input": usage.prompt_tokens, "output": usage.completion_tokens}
                    if usage is not None
                    else None
                ),
                cost_details=(
                    {"total": usage.cost_usd}
                    if usage is not None and usage.cost_usd is not None
                    else None
                ),
            )


class _LangfuseObservationContext(AbstractContextManager[ObservationHandle]):
    def __init__(self, stack: ExitStack, observation: LangfuseObservation) -> None:
        self._stack = stack
        self._handle = _LangfuseObservationHandle(observation)

    @override
    def __enter__(self) -> ObservationHandle:
        return self._handle

    @override
    def __exit__(
        self,
        exception_type: type[BaseException] | None,
        exception: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        with _sdk_errors_as_tracing_errors("observation end"):
            self._stack.__exit__(exception_type, exception, traceback)


class LangfuseTracingRuntime(TracingRuntime):
    def __init__(self, *, public_key: str, secret_key: str, host: str) -> None:
        self._client = Langfuse(
            public_key=public_key,
            secret_key=secret_key,
            host=host,
            # Ignore HTTP(S)_PROXY env vars: the Langfuse server is local and
            # machine-level proxies break OTLP export to localhost.
            httpx_client=httpx.Client(trust_env=False),
        )
        self._shutdown_done = False

    @override
    def _root_observation(self, request: RootObservationRequest) -> ObservationContext:
        stack = ExitStack()
        with _sdk_errors_as_tracing_errors("root observation start"):
            try:
                stack.enter_context(
                    propagate_attributes(
                        session_id=request.session_id,
                        tags=list(request.tags),
                        trace_name=request.name,
                    )
                )
                observation = stack.enter_context(
                    self._client.start_as_current_observation(
                        as_type="span",
                        name=request.name,
                        input=request.input,
                        metadata=request.metadata,
                        # FastAPI's own OpenTelemetry span is current inside requests and the
                        # jobs they start; without a fresh trace every run of a batch would
                        # nest under it and share one trace (and its scores).
                        trace_context={"trace_id": self._client.create_trace_id()},
                    )
                )
            except BaseException:
                stack.close()
                raise
        return _LangfuseObservationContext(stack, observation)

    @override
    def _span(self, request: SpanRequest) -> ObservationContext:
        stack = ExitStack()
        with _sdk_errors_as_tracing_errors("span start"):
            observation = stack.enter_context(
                self._client.start_as_current_observation(
                    as_type="span",
                    name=request.name,
                    input=request.input,
                    metadata=request.metadata,
                )
            )
        return _LangfuseObservationContext(stack, observation)

    @override
    def _generation(self, request: GenerationRequest) -> ObservationContext:
        stack = ExitStack()
        with _sdk_errors_as_tracing_errors("generation start"):
            observation = stack.enter_context(
                self._client.start_as_current_observation(
                    as_type="generation",
                    name=request.name,
                    model=request.model,
                    input=request.input,
                    metadata=request.metadata,
                )
            )
        return _LangfuseObservationContext(stack, observation)

    @override
    def _score(self, score: TraceScore) -> None:
        with _sdk_errors_as_tracing_errors("score"):
            self._client.create_score(
                trace_id=score.trace_id,
                name=score.name,
                value=score.value,
                data_type=NUMERIC_SCORE_TYPE,
                comment=score.comment,
            )

    @override
    def _flush(self) -> None:
        with _sdk_errors_as_tracing_errors("flush"):
            self._client.flush()

    @override
    def _shutdown(self) -> None:
        # Shutdown joins the SDK's background threads; a second call on the
        # same client can deadlock, so run it at most once per runtime.
        if self._shutdown_done:
            return
        self._shutdown_done = True
        with _sdk_errors_as_tracing_errors("shutdown"):
            self._client.shutdown()

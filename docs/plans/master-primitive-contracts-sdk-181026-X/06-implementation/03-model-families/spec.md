# Model Families Implementation (language models, embeddings, decisions)

## Overview

Split the old `infrastructure/llm` grab-bag into three ABC families — `LanguageModel`, `EmbeddingModel`, `DecisionModel` — each with one `@final` operation, a request/result DTO pair, a family error hierarchy and in-base tracing. Rewrite the LiteLLM and sentence-transformers adapters as hook implementations. Delete `rag_sdk/tracing/wrappers.py`.

## Files to Modify/Create

- `rag_sdk/language_models/base.py` — `LanguageModel` ABC (replaces `LLMProvider` Protocol).
- `rag_sdk/language_models/schemas.py` — `ChatRole`, `ChatMessage`, `ToolCall`, `ToolSpec`, `CompletionRequest`, `CompletionResult`, `LanguageModelName`. Delete `LLMMessage` (TypedDict), `LLMResponse`, `LLMUsage` (→ `ModelUsage`), `DecisionQuestion`, `DecisionResult` (→ decisions).
- `rag_sdk/language_models/errors.py` — `LanguageModelError`, `LanguageModelRequestError`, `LanguageModelAuthenticationError`, `MalformedToolArgumentsError`, `JsonOutputParseError`.
- `rag_sdk/language_models/json_output.py` — keep `parse_json_array`, `parse_json_string_array`; return `list[JsonObject]` / `list[str]`.
- `rag_sdk/embeddings/{base,schemas,errors}.py` (new).
- `rag_sdk/decisions/{base,schemas,errors}.py` (new).
- `rag_sdk/core/errors.py` — add `ModelUnavailableError`.
- `rag_sdk/core/lazy_loading.py` (new) — `LazyLoadedModel`.
- `rag_sdk/integrations/litellm/schemas.py` (new) — `LiteLLMCallArguments` (moved from `rag_server/infrastructure/provider_connections/schemas.py`) + `ChatToolCallPayload`/`ChatFunctionCallPayload` Protocols (moved from `providers/base.py`; these describe SDK response objects, they are not ports and stay `Protocol`).
- `rag_sdk/integrations/litellm/{language_model,embedding_model,decision_model,error_translation,runtime,retries,costs}.py` — rewrite.
- `rag_sdk/integrations/litellm/runtime.py` — stop importing `rag_server.config.prepare_model_gateway_environment`; take a `LiteLLMRuntimeConfig(drop_params: bool, proxy_bypass_hosts: tuple[str, ...])` argument in `configure_litellm_runtime(config)`; the server builds the config from `Settings` (module 13).
- `rag_sdk/integrations/sentence_transformers/embedding_model.py` — rewrite.
- `rag_sdk/tracing/wrappers.py` — delete.
- Callers: every `.complete(`, `.complete_with_tools(`, `.embed_documents(`, `.embed_query(`, `.decide(` (list in exploration T3: `answering.py:38`, `multi_query.py:31`, `agentic.py:82,122`, `llm_reranker.py:48`, `evidence_judge.py:66`, `connection_testing.py:55-61`, `vector_retriever.py:43`, `jobs/service.py:101`, `retrieval_support.py:23-24`, `ingestion/pipeline.py:260`, `chunkers.py:300`, `correctness_judge.py:29`).
- `rag_server/application/providers/factory.py` — remove `_build_traced_*`, pass `tracing=` into adapter constructors (full rewrite in module 13).
- `tests/conftest.py` `FakeChat`, `FakeEmbeddings` and every subclass/standalone fake listed in exploration (`StubChat`, `DescendingScoreJudge`, `ProseJudge`, `NullScoreJudge`, `UnreachableChat`, `ExplodingChat`, `FailingChat`, `CountingEmbeddings`) — subclass the ABCs and implement hooks only.

## Implementation Guidelines

### Language models

```python
# rag_sdk/language_models/schemas.py
from enum import StrEnum
from typing import Literal

from pydantic import Field, JsonValue

from rag_sdk.core.schemas import FrozenModel, JsonObject, ModelUsage

ChatRole = Literal["system", "user", "assistant", "tool"]


class LanguageModelName(StrEnum):
    LITELLM = "litellm"


class ToolCall(FrozenModel):
    call_id: str
    name: str
    arguments: JsonObject = {}


class ToolSpec(FrozenModel):
    name: str
    description: str
    parameters_schema: JsonObject


class ChatMessage(FrozenModel):
    role: ChatRole
    content: str | None = None
    tool_call_id: str | None = None
    tool_calls: tuple[ToolCall, ...] = ()

    @classmethod
    def system(cls, content: str) -> "ChatMessage": ...
    @classmethod
    def user(cls, content: str) -> "ChatMessage": ...


class CompletionRequest(FrozenModel):
    messages: tuple[ChatMessage, ...] = Field(min_length=1)
    tools: tuple[ToolSpec, ...] = ()


class CompletionResult(FrozenModel):
    content: str | None
    tool_calls: tuple[ToolCall, ...] = ()
    finish_reason: str = ""
    usage: ModelUsage = ModelUsage()

    @property
    def text(self) -> str:
        return self.content or ""
```

`ChatMessage.system/user` are constructor classmethods (no behaviour beyond construction) — they replace the dict literals `{"role": "system", "content": ...}` repeated in 6 modules. `ToolCall.id` → `call_id` (avoid builtin shadow). `ToolSpec.parameters` → `parameters_schema`.

```python
# rag_sdk/language_models/base.py
from abc import abstractmethod
from typing import ClassVar, final

from rag_sdk.core.component import ModelBackedComponent
from rag_sdk.language_models.schemas import CompletionRequest, CompletionResult, LanguageModelName
from rag_sdk.tracing.payloads import completion_payload, messages_payload
from rag_sdk.tracing.schemas import GenerationRequest, ObservationUpdate, ObservationUsage


class LanguageModel(ModelBackedComponent):
    family: ClassVar[str] = "language_model"
    name: ClassVar[LanguageModelName]

    @final
    def complete(self, request: CompletionRequest) -> CompletionResult:
        generation = GenerationRequest(
            name=self.span_name("complete"),
            model=self.model_name,
            input=messages_payload(request.messages),
            metadata={"component": self.name, "tools": [tool.name for tool in request.tools]},
        )
        with self._tracing.generation(generation) as observation:
            result = self._complete(request)
            observation.update(
                ObservationUpdate(
                    output=completion_payload(result),
                    metadata={"finish_reason": result.finish_reason},
                    usage=ObservationUsage(
                        prompt_tokens=result.usage.prompt_tokens,
                        completion_tokens=result.usage.completion_tokens,
                        cost_usd=result.usage.cost_usd,
                    ),
                )
            )
            return result

    @abstractmethod
    def _complete(self, request: CompletionRequest) -> CompletionResult: ...
```

`complete_with_tools` disappears: tools ride in `CompletionRequest.tools`. Callers: `agentic.py:82` → `self._language_model.complete(CompletionRequest(messages=..., tools=toolbox.tool_specs()))`.

`ObservationUsage` construction from `ModelUsage` is repeated in three bases → add `observation_usage(usage: ModelUsage) -> ObservationUsage` to `rag_sdk/tracing/payloads.py` and use it everywhere.

`rag_sdk/tracing/payloads.py`: rename `serialize_messages` → `messages_payload(messages: Sequence[ChatMessage]) -> list[JsonObject]`, `serialize_response` → `completion_payload(result: CompletionResult) -> JsonObject`.

LiteLLM adapter:

```python
# rag_sdk/integrations/litellm/language_model.py
class LiteLLMLanguageModel(LanguageModel):
    name = LanguageModelName.LITELLM

    def __init__(
        self,
        *,
        call_arguments: LiteLLMCallArguments,
        display_model_name: str,
        max_attempts: int,
        generation_options: JsonObject | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        ...

    @property
    @override
    def model_name(self) -> str:
        return self._display_model_name

    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        # body of LiteLLMChat._request (litellm_chat.py:84-121) with:
        #  - to_sdk_message(message: ChatMessage) reading attributes, not dict keys
        #  - error types LanguageModelRequestError / LanguageModelAuthenticationError
        #  - usage built as ModelUsage
        #  - `getattr(completion, "usage", None)` kept: litellm ModelResponse attribute is optional
```

`translated_litellm_errors(..., request_error_type, authentication_error_type)` — make `authentication_error_type` **required** (today optional; reranker/decision forgot it — exploration T6 §1). Signature:

```python
@contextmanager
def translated_litellm_errors(
    *,
    operation: str,
    secret_values: tuple[str, ...],
    request_error_type: type[RagSdkError],
    authentication_error_type: type[ProviderAuthenticationError],
) -> Iterator[None]: ...
```

The `except Exception` + `_raised_by_litellm` filter stays (it re-raises non-provider errors; litellm has no single base class) — the one `# litellm raises provider errors from many modules without a common base` comment goes on that `except`.

### Embeddings

```python
# rag_sdk/embeddings/schemas.py
EmbeddingInputType = Literal["document", "query"]


class EmbeddingModelName(StrEnum):
    LITELLM = "litellm"
    SENTENCE_TRANSFORMERS = "sentence_transformers"


class EmbeddingRequest(FrozenModel):
    texts: tuple[str, ...] = Field(min_length=1)
    input_type: EmbeddingInputType


class EmbeddingResult(FrozenModel):
    vectors: tuple[tuple[float, ...], ...]
    dimensions: int = Field(gt=0)
    usage: ModelUsage = ModelUsage()
```

```python
# rag_sdk/embeddings/base.py
class EmbeddingModel(ModelBackedComponent):
    family: ClassVar[str] = "embedding"
    name: ClassVar[EmbeddingModelName]

    def __init__(self, *, batch_size: int, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._batch_size = batch_size

    @final
    def embed(self, request: EmbeddingRequest) -> EmbeddingResult:
        span = SpanRequest(
            name=self.span_name("embed"),
            input=clip_texts(list(request.texts)),
            metadata={"component": self.name, "model": self.model_name, "input_type": request.input_type, "texts": len(request.texts)},
        )
        with self._tracing.span(span) as observation:
            batches = [self._embed_batch(batch, request.input_type) for batch in batched(request.texts, self._batch_size)]
            vectors = tuple(vector for batch in batches for vector in batch.vectors)
            self._ensure_one_vector_per_text(request, vectors)
            dimensions = self._uniform_dimensions(vectors)
            usage = functools.reduce(ModelUsage.plus, (batch.usage for batch in batches), ModelUsage())
            observation.update(ObservationUpdate(metadata={"dimensions": dimensions}, usage=observation_usage(usage)))
            return EmbeddingResult(vectors=vectors, dimensions=dimensions, usage=usage)

    @abstractmethod
    def _embed_batch(self, texts: tuple[str, ...], input_type: EmbeddingInputType) -> EmbeddingBatch: ...
```

- `EmbeddingBatch(FrozenModel)`: `vectors: tuple[tuple[float, ...], ...]`, `usage: ModelUsage = ModelUsage()` — lives in `embeddings/schemas.py`.
- `batched(items: Sequence[T], size: int) -> Iterator[tuple[T, ...]]` lives in `rag_sdk/core/batching.py` (`itertools.batched` is 3.12+; floor is 3.11).
- `_ensure_one_vector_per_text(request, vectors)` and `_uniform_dimensions(vectors) -> int` are module-level private functions in `embeddings/base.py` (keeps the ABC surface to `embed` + `_embed_batch`). They raise `EmbeddingCountMismatchError(EmbeddingFailedError)` (attributes `expected`, `received`) and `EmbeddingDimensionsMismatchError(EmbeddingFailedError)` (attribute `dimensions: tuple[int, ...]`).
- Delete `embed_documents`/`embed_query`/`dimensions` everywhere. `LiteLLMEmbeddings` → `LiteLLMEmbeddingModel` with `_embed_batch` = old `_embed_batch` (error types `EmbeddingRequestError`/`EmbeddingAuthenticationError`). LiteLLM has no document/query asymmetry → `input_type` unused in that hook (keep the parameter, prefix nothing).
- `LocalEmbeddings` → `SentenceTransformersEmbeddingModel(EmbeddingModel)`:
  - constructor `__init__(self, *, model_name: str, batch_size: int, query_prompt_name: str | None = None, query_prefix: str | None = None, document_prefix: str | None = None, trust_remote_code: bool = False, tracing=None)` (all keyword-only; FBT rule).
  - model loads lazily through `LazyLoadedModel` (uniform with cross-encoder + LettuceDetect).
  - `_embed_batch` applies `query_prefix` + `prompt_name=query_prompt_name` when `input_type == "query"`, `document_prefix` otherwise; `normalize_embeddings=True` stays.

```python
# rag_sdk/core/lazy_loading.py
from collections.abc import Callable
from threading import Lock
from typing import Generic, TypeVar

ModelT = TypeVar("ModelT")


class LazyLoadedModel(Generic[ModelT]):
    def __init__(self, *, load: Callable[[], ModelT]) -> None:
        self._load = load
        self._model: ModelT | None = None
        self._lock = Lock()

    def get(self) -> ModelT:
        with self._lock:
            if self._model is None:
                self._model = self._load()
            return self._model
```

`ModelUnavailableError(RagSdkError)` (core/errors.py) with `model_name` attribute replaces `rag_server…LocalModelNotDownloadedError` inside SDK adapters; the server maps it to the same HTTP response the old error mapped to (grep `LocalModelNotDownloadedError` in `rag_server/api`).

### Decisions

```python
# rag_sdk/decisions/schemas.py
class DecisionModelName(StrEnum):
    LITELLM = "litellm"


class DecisionQuestion(FrozenModel):
    question_id: str
    instructions: str
    criteria: dict[str, str] = Field(min_length=1)


class DecisionRequest(FrozenModel):
    context: dict[str, str] = Field(min_length=1)
    questions: tuple[DecisionQuestion, ...] = Field(min_length=1)


class DecisionResult(FrozenModel):
    probabilities: dict[str, Score]
    usage: ModelUsage = ModelUsage()
```

`DecisionQuestion.type: Literal["noul"]` is removed from the DTO (the adapter always sends `"noul"`: `NOUL_ANSWER_TYPE` constant in `integrations/litellm/decision_model.py`). `state: dict[str, object]` → `context: dict[str, str]` (only caller passes three strings).

```python
# rag_sdk/decisions/base.py
class DecisionModel(ModelBackedComponent):
    family: ClassVar[str] = "decision"
    name: ClassVar[DecisionModelName]

    @final
    def decide(self, request: DecisionRequest) -> DecisionResult:
        generation = GenerationRequest(name=self.span_name("decide"), model=self.model_name, input=request.model_dump(mode="json"), metadata={"component": self.name})
        with self._tracing.generation(generation) as observation:
            result = self._decide(request)
            missing_question_ids = {question.question_id for question in request.questions} - result.probabilities.keys()
            if missing_question_ids:
                raise DecisionIncompleteError(missing_question_ids=tuple(sorted(missing_question_ids)))
            observation.update(ObservationUpdate(output=result.probabilities, usage=observation_usage(result.usage)))
            return result

    @abstractmethod
    def _decide(self, request: DecisionRequest) -> DecisionResult: ...
```

`DecisionIncompleteError(DecisionFailedError)`. `LiteLLMDecisionModel._decide` passes `authentication_error_type=DecisionAuthenticationError` (bug fix) and keeps the 30-second timeout cap.

### Call-site example

```python
# before (domain/strategies/answering.py:38)
response = llm.complete([{"role": "system", "content": ANSWER_SYSTEM_PROMPT}, {"role": "user", "content": prompt}])

# after
result = language_model.complete(
    CompletionRequest(messages=(ChatMessage.system(ANSWER_SYSTEM_PROMPT), ChatMessage.user(prompt)))
)
```

```python
# before (domain/retrieval/vector_retriever.py:43)
query_vector = self._embeddings.embed_query(query)

# after
query_vector = self._embedding_model.embed(EmbeddingRequest(texts=(request.query,), input_type="query")).vectors[0]
```

## Dependencies

- Module 02 (`Component`, `ModelBackedComponent`, tracing DTOs, `ModelUsage`).

## Integration Notes

- `model_name` is the abstract property every model-backed family exposes; `TracingReranker`'s `getattr(wrapped, "model_name", "unknown")` disappears with the wrappers.
- Factories (module 13) construct adapters with `tracing=self._tracing`; the reranker LLM fallback (`LLMListwiseReranker`) receives an already traced `LanguageModel` and traces itself (module 07).
- `rag_server/application/providers/connection_testing.py` probes become: `language_model.complete(CompletionRequest(messages=(ChatMessage.user(PROBE_PROMPT),)))`, `embedding_model.embed(EmbeddingRequest(texts=(PROBE_TEXT,), input_type="query"))`, `reranker.rerank(...)`, `decision_model.decide(...)`.

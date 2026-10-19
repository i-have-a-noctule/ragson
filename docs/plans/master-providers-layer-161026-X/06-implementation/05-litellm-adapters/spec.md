# LiteLLM & Local Adapters Implementation

## Overview

These adapters implement our ports (`LLMProvider`, `EmbeddingProvider`, `Reranker` and `DecisionModel`) on top of LiteLLM 1.105.1 and sentence-transformers. They are built from `ConnectionCredentials` plus a model id. They also handle retries, error translation, secret redaction, cost capture and tracing wrappers.

## Files to Modify/Create

- `infrastructure/providers/litellm_runtime.py` (new): `configure_litellm_runtime() -> None` and `get_litellm() -> ModuleType`.
- `infrastructure/providers/credentials.py` (new): `build_litellm_arguments(credentials: ConnectionCredentials, capability: ProviderCapability, model: str) -> LiteLLMCallArguments`.
- `infrastructure/providers/retries.py` (new): `call_with_retries(operation: Callable[[], T], *, max_attempts: int) -> T`.
- `infrastructure/providers/redaction.py` (new): `redact_secrets(message: str, secrets: Iterable[str]) -> str`.
- `infrastructure/providers/litellm_chat.py` (new): `LiteLLMChat`, which implements `LLMProvider`.
- `infrastructure/providers/litellm_embeddings.py` (new): `LiteLLMEmbeddings`, which implements `EmbeddingProvider`.
- `infrastructure/providers/litellm_reranker.py` (new): `LiteLLMReranker`, which implements `Reranker`.
- `infrastructure/providers/litellm_decision_model.py` (new): `LiteLLMDecisionModel`, which implements `DecisionModel`.
- `infrastructure/providers/local_embeddings.py` (moved from `infrastructure/llm/local_embeddings.py`): add `local_files_only=True`, `query_prefix`/`document_prefix` and `trust_remote_code`.
- `infrastructure/providers/local_cross_encoder_reranker.py` (new): `LocalCrossEncoderReranker`, which implements `Reranker`.
- `infrastructure/tracing/wrappers.py`: forward cost; add `TracingReranker` and `TracingDecisionModel`.
- `infrastructure/tracing/schemas.py`: `UsagePayload.cost_usd: float | None = None`.
- `infrastructure/tracing/langfuse_runtime.py`: put the cost into the generation update.
- Delete:
  - `infrastructure/llm/openrouter_chat.py`
  - `infrastructure/llm/openrouter_embeddings.py`
  - `infrastructure/llm/openrouter_connection.py`
  - `infrastructure/model_clients/jev_correctness_judge.py`

  First move the reusable helpers out of `openrouter_chat.py:19-62` (`_to_sdk_message`, `_to_tool_call`, `_to_tool_spec`) into `litellm_chat.py`. The message and tool shapes are identical.

## Implementation Guidelines

### litellm_runtime.py
```python
LOCALHOST_PROXY_BYPASS = ("localhost", "127.0.0.1")
_configured = False
_configure_lock = threading.Lock()


def configure_litellm_runtime() -> None:
    global _configured
    with _configure_lock:
        if _configured:
            return
        os.environ.setdefault("LITELLM_LOCAL_MODEL_COST_MAP", "True")
        os.environ.setdefault("LITELLM_LOCAL_ANTHROPIC_BETA_HEADERS", "True")
        for variable in ("NO_PROXY", "no_proxy"):
            entries = [entry for entry in os.environ.get(variable, "").split(",") if entry]
            os.environ[variable] = ",".join(dict.fromkeys([*entries, *LOCALHOST_PROXY_BYPASS]))
        import litellm  # noqa: PLC0415 — must happen after the env vars above

        litellm.suppress_debug_info = True
        if litellm.callbacks or litellm.success_callback or litellm.failure_callback:
            raise RuntimeError("litellm callbacks must stay empty; tracing is done by our wrappers")
        _configured = True


def get_litellm() -> ModuleType:
    configure_litellm_runtime()
    return importlib.import_module("litellm")
```

### credentials.py
```python
@dataclass(frozen=True)
class LiteLLMCallArguments:
    model: str  # fully routed: "openrouter/openai/gpt-6-luna"
    keyword_arguments: dict[
        str, object
    ]  # api_key/api_base/api_version/aws_*/vertex_* ; contains plaintext secrets
    secret_values: tuple[str, ...]  # for redaction
```
Routing works like this:
- `prefix = spec.litellm_prefix_for(capability)`.
- `model = raw if raw.startswith(f"{prefix}/") else f"{prefix}/{raw}"`.

The keyword arguments depend on the provider type:

| Provider types | Keyword arguments |
|---|---|
| default (API-key types) | `api_key`, plus `api_base` when it is set |
| `azure_openai` | `api_key`, `api_base`, `api_version` |
| `azure_ai` | `api_key`, `api_base` |
| `bedrock` | `aws_region_name`, plus `aws_access_key_id`, `aws_secret_access_key` and optionally `aws_session_token`; or `aws_profile_name` (env connections only) |
| `vertex_ai` | `vertex_project` and `vertex_location`. For `vertex_credentials`: a user connection passes `json.loads(secret)` as a **dict**, validated to have `type == "service_account"` (otherwise `InvalidProviderConfigurationError`). An env connection passes `settings["vertex_credentials_path"]` when present, otherwise nothing (ADC). |
| `ollama`, `openai_compatible`, `anthropic_compatible` | `api_base` (required), plus `api_key` when it is set. For `openai_compatible` with no key, pass `api_key="not-needed"`, because the OpenAI SDK refuses an empty key. |

Common rules:
- Every call gets `timeout=settings.provider_request_timeout_seconds`.
- Validate `api_base` with `urllib.parse.urlsplit`. The scheme must be `http` or `https`, `netloc` must be non-empty, and there must be no `username` or `password`. Do this when the connection is saved (module 06) and again here.
- A required secret that is missing raises `MissingApiKeyError(f"{connection_id} has no {field}")`.

### retries.py
- Retry these errors: `litellm.RateLimitError`, `litellm.InternalServerError`, `litellm.ServiceUnavailableError`, `litellm.Timeout` and `litellm.APIConnectionError`.
- Attempt `n` sleeps `min(2 ** (n - 1), 8)` seconds plus up to 0.25 seconds of jitter.
- Do not retry `AuthenticationError`, `BadRequestError`, `NotFoundError` or `PermissionDeniedError`.
- `max_attempts` comes from `settings.provider_max_attempts`.
- Always pass `num_retries=0` to litellm, so its global retry state is never touched.

### LiteLLMChat (orientative)
```python
class LiteLLMChat:
    def __init__(
        self, call_arguments: LiteLLMCallArguments, *, display_model_name: str, max_attempts: int
    ) -> None: ...
    @property
    def model_name(self) -> str:
        return self._display_model_name  # bare model id, e.g. "openai/gpt-6-luna"

    def complete(self, messages: list[LLMMessage]) -> LLMResponse:
        return self._request(messages, tools=None)

    def complete_with_tools(self, messages, tools) -> LLMResponse:
        return self._request(messages, tools)

    def _request(self, messages, tools) -> LLMResponse:
        litellm = get_litellm()
        request = {
            "model": self._call_arguments.model,
            "messages": [to_sdk_message(m) for m in messages],
            "num_retries": 0,
            **self._call_arguments.keyword_arguments,
        }
        if tools:
            request["tools"] = [to_tool_spec(tool) for tool in tools]
        try:
            response = call_with_retries(
                lambda: litellm.completion(**request), max_attempts=self._max_attempts
            )
        except litellm.AuthenticationError as error:
            raise ProviderAuthenticationError(self._redact(error)) from error
        except (OpenAIError, litellm.BudgetExceededError) as error:
            raise LLMRequestError(f"chat request failed: {self._redact(error)}") from error
        choice = response.choices[0]
        return LLMResponse(
            content=choice.message.content,
            tool_calls=[to_tool_call(call) for call in choice.message.tool_calls or []],
            usage=LLMUsage(
                prompt_tokens=response.usage.prompt_tokens,
                completion_tokens=response.usage.completion_tokens,
                cost_usd=response_cost(response),
            ),
            finish_reason=choice.finish_reason or "",
        )
```
- `response_cost(response)` returns `response._hidden_params.get("response_cost")` as `float | None`, and treats `0.0` for a model that is not in the cost map as `None`. Do not use `completion_cost` (it raises `ModelNotMappedError`). Use `litellm.model_cost` to check whether a model is mapped.
- Catch `openai.OpenAIError` as the base, because every litellm exception subclasses openai's. Also catch the stray exceptions: `BudgetExceededError`, plus a bare `Exception` raised by the litellm wrapper. Only catch the bare `Exception` when it comes from litellm (`error.__class__.__module__.startswith("litellm")`), and translate it to `LLMRequestError`.

### LiteLLMEmbeddings
- `embed_documents` batches by `batch_size` (taken from `settings.embedding_batch_size`). It calls `litellm.embedding(model=..., input=batch, **keyword_arguments)`, sorts by `item["index"]`, and checks the count, raising `EmbeddingCountMismatchError` on a mismatch. These are the same semantics as `openrouter_embeddings.py:34-50`.
- `embed_query(text)` returns `embed_documents([text])[0]`.
- `model_name` is the bare model id (`openai/text-embedding-3-small`). This keeps `collection_name_for` stable.
- Add the `dimensions` property: `int | None`, set lazily from the first vector produced.
- Errors are wrapped as `EmbeddingEncodeError`. Authentication errors are wrapped as `ProviderAuthenticationError`.

### LiteLLMReranker
```python
class LiteLLMReranker:
    name = "provider_rerank"

    def rerank(
        self, query: str, chunks: list[RetrievedChunk], *, top_k: int
    ) -> list[RetrievedChunk]:
        if not chunks:
            return []
        response = litellm.rerank(
            model=...,
            query=query,
            documents=[chunk.text for chunk in chunks],
            top_n=min(top_k, len(chunks)),
            return_documents=False,
            **keyword_arguments,
        )
        ordered = sorted(
            response.results, key=lambda result: result["relevance_score"], reverse=True
        )
        return [
            chunks[result["index"]].model_copy(update={"score": float(result["relevance_score"])})
            for result in ordered[:top_k]
        ]
```
- Wrap failures in `RerankRequestError`. On failure, do **not** fall back silently, because the role was explicitly selected.
- Usage is read from `response.meta`. For a reranker, only cost is recorded on the trace, with no tokens.

### LiteLLMDecisionModel
```python
def decide(self, state, questions) -> DecisionResult:
    response = litellm.systemone(
        model=self._call_arguments.model,
        state=state,
        questions={
            question_id: {"type": q.type, "instructions": q.instructions, "criteria": q.criteria}
            for question_id, q in questions.items()
        },
        **self._call_arguments.keyword_arguments,
    )
    probabilities = {
        question_id: float(answer.noul) for question_id, answer in response.answers.items()
    }
    usage = LLMUsage(
        prompt_tokens=getattr(response.usage, "input_tokens", 0) or 0,
        completion_tokens=getattr(response.usage, "output_tokens", 0) or 0,
        cost_usd=response._hidden_params.get("response_cost"),
    )
    return DecisionResult(probabilities=probabilities, usage=usage)
```
- Failures are wrapped as `DecisionRequestError`.
- `systemone` ignores `client=`, so proxy bypass depends on `NO_PROXY`, which `configure_litellm_runtime` sets.
- Keep the 30-second timeout the old Jev client used: `timeout=min(settings.provider_request_timeout_seconds, 30.0)`. Define it as `DECISION_REQUEST_TIMEOUT_SECONDS = 30.0`.

### Local adapters
- `LocalEmbeddings(spec_or_model_id, batch_size, *, query_prompt_name, query_prefix, document_prefix, trust_remote_code)`:
  - Load with `SentenceTransformer(model_id, local_files_only=True, trust_remote_code=trust_remote_code)`.
  - When the files are missing (`OSError`), raise `LocalModelNotDownloadedError(model_id)`, not `EmbeddingModelLoadError`.
  - Add the prefixes before encoding.
- `LocalCrossEncoderReranker(model_id)`:
  - Load `CrossEncoder(model_id, local_files_only=True)` lazily, behind a `threading.Lock`, following `lettucedetect_detector.py:42-46`.
  - `rerank` calls `model.predict([(query, chunk.text) ...])`, sorts by score and returns the top_k, with `score` set to the float.
  - `name = "local_cross_encoder"`.
- Free-text HF ids always get `trust_remote_code=False`. Catalog entries with `requires_remote_code` load with `True` only after the user confirms the download with `accept_remote_code=True`. That flag is persisted by module 07, in the marker file next to the model.

### Tracing
- `TracingLLMProvider` (`wrappers.py:12-54`): add `cost_usd=response.usage.cost_usd` to `UsagePayload`.
- `langfuse_runtime.py`: in the generation's `update(usage=...)` mapping, pass `cost_details={"total": usage.cost_usd}` when it is not `None`.
- `TracingReranker(wrapped: Reranker, tracing)` opens `span("rerank.provider", input={"query": ..., "candidate_count": n}, metadata={"model": ...})`.
- `TracingDecisionModel(wrapped, tracing)` opens `generation("decision.decide", model=wrapped.model_name, input=state)` and updates with the probabilities and usage.

## Dependencies

- Module 01 (litellm).
- Modules 02, 03 and 04 (`ConnectionCredentials` and catalog specs).

## Integration Notes

- Module 06's `ProviderFactory` is the only constructor of these adapters. It wraps them with the tracing decorators.
- `model_name` contract: it returns the bare user-facing model id. `RAGResult.model`, the collection names and the trace metadata all depend on it.
- These errors must be added to `UPSTREAM_PROVIDER_ERRORS` in module 09: `ProviderAuthenticationError` (it subclasses `LLMRequestError`, so it is already covered), `RerankRequestError`, `DecisionRequestError` and `LocalModelNotDownloadedError`. The last one is mapped separately to 409.

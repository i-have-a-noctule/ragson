# Technical Design

## Architecture Decisions

1. **The ports stay where they are; adapters move to a new package.** `infrastructure/llm/` keeps the model contracts: `base.py` (Protocols), `schemas.py`, `errors.py` and `json_output.py`. The new package `infrastructure/providers/` owns the catalog, connections, secrets, the LiteLLM adapters, the local adapters and the factory. Delete:
   - `infrastructure/llm/openrouter_chat.py`
   - `infrastructure/llm/openrouter_embeddings.py`
   - `infrastructure/llm/openrouter_connection.py`
   - `infrastructure/llm/registry.py`
   - `infrastructure/model_clients/jev_correctness_judge.py`

   Move `infrastructure/llm/local_embeddings.py` to `infrastructure/providers/local_embeddings.py`.
2. **There are three connection sources and one merged view.** `ProviderConnectionService.list_connections()` merges three sources into one list:
   - `builtin:local`, which is always present;
   - `env:<type>`, discovered by `discover_environment_connections()`;
   - `usr_<hex>`, read from SQLite.

   Every consumer sees only `ProviderConnection` plus a `ConnectionCredentials` object that is resolved on demand.
3. **Adapters are cached by revision.** `ProviderFactory` caches the built adapters by `AdapterKey(connection_id, connection_revision, capability, model)`.
   - The revision of a user connection is `updated_at.isoformat()`.
   - The revision of an env or builtin connection is the constant `"static"`.
   - Updating a connection changes its revision, so its stale adapters are never hit again.
   - The cache is an `OrderedDict` with an LRU bound of 64 entries, guarded by a `threading.Lock`.
4. **Selections are resolved once per request.** In the API layer, `resolve_providers_or_http(selections, service, resolver)` returns `ResolvedProviders`. `ResolvedProviders` holds the adapters plus a hashable `ResolvedProvidersKey`.
   - `composition.get_strategy_deps(key)` and `get_evaluation_deps(key)` keep `@lru_cache(maxsize=32)`, keyed by that key, so the in-memory index caches in `BM25Retriever._index_cache` survive between requests.
   - Inside those cached functions, the adapters are obtained from the factory by key. The factory returns the same instance for the same key.
5. **Role resolution order** (implemented in `application/providers/resolution.py`):
   ```
   explicit request selection
     → stored UI default (provider_role_defaults)
       → Settings default (<role>_connection_id or default_connection_id, plus the <role>_model setting)
         → fallback: judge_llm uses llm; rerank uses LLMListwiseReranker(llm)
           → MissingProviderRoleError (llm, embedding)   |   None (decision)
   ```
   An empty `rerank_model` setting means there is no env rerank default.
6. **Capability validation.** A selection is valid when all four hold:
   - the connection exists;
   - `ROLE_CAPABILITY[role]` is in `connection.enabled_capabilities`;
   - the status is not `locked`;
   - for local models, the model has been downloaded.

   One exception applies to the rerank role. When the selected connection has `llm` but not `rerank`, the reranker is built as `LLMListwiseReranker(factory.chat(connection, model))`.
7. **LiteLLM runtime hygiene.** `infrastructure/providers/litellm_runtime.py` has `configure_litellm_runtime()`, which `composition.lifespan` calls first, before any adapter is built. It does five things:
   - sets `LITELLM_LOCAL_MODEL_COST_MAP=True` and `LITELLM_LOCAL_ANTHROPIC_BETA_HEADERS=True` with `os.environ.setdefault`;
   - appends `localhost,127.0.0.1` to `NO_PROXY`/`no_proxy`;
   - imports litellm;
   - sets `litellm.suppress_debug_info = True`;
   - asserts that `litellm.callbacks`, `litellm.success_callback` and `litellm.failure_callback` are empty.

   Every adapter module gets litellm through `get_litellm()`, and never through a top-level `import litellm`. This keeps the import cost (about 2 seconds) and the ordering under control.
8. **Secrets.** `SecretCipher` wraps `MultiFernet`.
   - Plaintext is `json.dumps({"connection_id": id, "secrets": {...}})`.
   - `decrypt(connection_id, token)` raises `SecretDecryptionError` when the token is invalid or the id does not match.
   - At startup, `rotate_all()` re-encrypts every row with the primary key.
   - Secrets live in memory only inside `ConnectionCredentials.secret_values: dict[str, SecretStr]`, and in the litellm kwargs built just before each call.
9. **Errors become HTTP responses inside the routers**, following the existing pattern (there are no global handlers). Workflow routers map the provider-resolution errors in `api/dependencies.py::resolve_providers_or_http`. The new upstream errors are added to `UPSTREAM_PROVIDER_ERRORS`.
10. **Local models never download implicitly.** `LocalEmbeddings` and `LocalCrossEncoderReranker` load with `local_files_only=True`. Downloads happen only through `POST /providers/local-models/download`, which goes through `LocalModelManager`.

## Patterns & Conventions

- **Protocol ports:** mirror `infrastructure/llm/base.py` (`LLMProvider`, `EmbeddingProvider`).
- **Name-to-spec registry dict:** mirror `domain/strategies/registry.py` (`STRATEGY_CLASSES`, `build_strategy`, `available_strategies`). The catalog is `PROVIDER_CATALOG: dict[ProviderType, ProviderTypeSpec]`.
- **SQLite store:** mirror `infrastructure/history/sqlite_store.py`:
  - `SCHEMA_SQL = files("infrastructure.providers").joinpath("schema.sql").read_text(...)`
  - `closing(sqlite3.connect(..., timeout=CONNECT_TIMEOUT_SECONDS))`, with `row_factory = sqlite3.Row` and WAL.
  - `sqlite3.Error` is wrapped into a package error.
- **In-memory async task registry:** mirror `application/indexes/registry.py` (`IndexBuildRegistry`) for `LocalModelDownloadRegistry`. Hold it on `app.state.local_model_downloads`, set in `composition.lifespan`, with an accessor that takes `request: Request`, like `composition.py:210-219`.
- **API slice:** mirror `api/knowledge_bases/` with `router.py`, `dependencies.py` and `schemas.py`.
- **Tracing decorators:** mirror `infrastructure/tracing/wrappers.py::TracingLLMProvider` and add `TracingReranker` and `TracingDecisionModel`.
- **Errors:** add flat `RuntimeError`/`ValueError` subclasses in each package's `errors.py`. Wrap vendor errors at the adapter boundary: `except OpenAIError as error: raise LLMRequestError(redact(...)) from error`.
- **Models:**
  - pydantic `BaseModel` with `ConfigDict(frozen=True)` for API and domain models;
  - `extra="forbid"` on request bodies;
  - `@dataclass(frozen=True)` for infrastructure value objects;
  - `StrEnum` for names used in request bodies, following `EmbeddingOption`, which this plan removes.
- **Naming:** full, unabbreviated names (`connection_id`, `enabled_capabilities`, `provider_secrets_master_keys`, `rank_fusion_smoothing_constant` style). The exception variable is `error`.
- **Logging:** `logger = get_logger(__name__)`. Events are snake_case with keyword fields. Never log secret values or the credential dicts.

## Dependencies

Run exactly this (uv CLI only; never edit `uv.lock` by hand):
```
uv add "litellm==1.105.1" "openai>=2.20,<3" "cryptography==50.0.2"
```
Then check `uv.lock`: `name = "litellm"` must be followed by `version = "1.105.1"`. The versions to avoid are 1.83.0 (silent backtrack), 1.82.7 and 1.82.8 (the March 2026 supply-chain compromise).
- `huggingface_hub` is already a transitive dependency through sentence-transformers. Use `snapshot_download`, `HfApi.model_info(files_metadata=True)`, `scan_cache_dir` and `try_to_load_from_cache`.
- `python-dotenv` is already transitive through pydantic-settings. Use `dotenv_values`.
- `tenacity` is already transitive. It is not used directly; write a small retry helper instead.

## Integration Points

| Location | Change |
|---|---|
| `config.py:8-59` `Settings` | Add provider settings (module 01). Remove `default_embedding`. Rename `jev_model` to `decision_model`. |
| `composition.py:72-94` `get_embedding_provider`, `get_chat_provider`, `get_judge_provider` | Delete. Replace with `get_provider_factory()`, `get_provider_connection_service()`, `get_provider_selection_resolver()`. |
| `composition.py:116-166` retrievers + `get_strategy_deps(embedding)` | Re-key on `ResolvedProvidersKey`. |
| `composition.py:169-190` `get_correctness_judge`, `get_evaluation_deps` | The judge is built from the resolved decision role (`DecisionCorrectnessJudge`). Re-key on `ResolvedProvidersKey`. |
| `composition.py:198-207` `get_ingestion_pipeline(embedding)` | Re-key on `EmbeddingKey(connection_id, revision, model)`. |
| `composition.py:229-255` `lifespan` | Call `configure_litellm_runtime()` first. Create `LocalModelDownloadRegistry`. Call `SecretCipher.rotate_all` through the service. Bootstrap uses the resolved default embedding role. |
| `domain/strategies/base.py:29-48` `StrategyDeps` | Rename `llm_reranker` to `reranker`. Add `providers_used: list[RoleProvenance]`. |
| `domain/strategies/base.py:189` `finalize` | Set `providers_used=self.deps.providers_used`. Sum cost into `token_usage`. |
| `domain/strategies/hybrid_bm25_rerank.py:27` | Change `deps.llm_reranker` to `deps.reranker`. |
| `domain/strategies/schemas.py:426-434` `RAGQuery` | Replace `embedding` with `providers: ProviderSelections`. |
| `application/jobs/schemas.py:56-64,88-107` `BatchRequest`, `EvaluationRequest` | Same replacement. |
| `application/jobs/service.py:65-89` `_execute_run` | Rebuild `RAGQuery` with `providers=request.providers`. |
| `api/knowledge_bases/schemas.py:7-9`, `application/indexes/schemas.py:43-46`, `application/ingestion/schemas.py:47-53` | Change `embedding: EmbeddingOption \| None` to `embedding: ProviderSelection \| None`. |
| `api/knowledge_bases/dependencies.py:18-40` | Resolve the embedding role. The query params `embedding_connection_id` and `embedding_model` replace `embedding`. |
| `api/rag/dependencies.py:16-35`, `api/evaluations/dependencies.py:11-20` | Use `resolve_providers_or_http`. |
| `api/dependencies.py:18-23` `UPSTREAM_PROVIDER_ERRORS` | Add `RerankRequestError`, `DecisionRequestError`, `ProviderAuthenticationError`. |
| `application/ingestion/pipeline.py:227-273` | Add `embedding_provider_type` and `embedding_dimensions` to the metadata. |
| `infrastructure/stores/metadata.py:39-47` `ingestion_collection_metadata` | New metadata keys. |
| `domain/retrieval/vector_retriever.py:40-46` | Compare the dimension of the query vector against the collection metadata. |
| `domain/evaluation/base.py:18-24` `EvaluationDeps` | `correctness_judge: CorrectnessJudge \| None`, now built from the decision role. |
| `domain/evaluation/schemas.py:50-60` `JevNoulAnswer`, `JevResponse` | Delete (LiteLLM parses the response). |
| `infrastructure/tracing/wrappers.py` | Pass cost into `UsagePayload`. Add `TracingReranker` and `TracingDecisionModel`. |
| `infrastructure/tracing/schemas.py` `UsagePayload` | Add `cost_usd: float \| None = None`. |
| `infrastructure/tracing/langfuse_runtime.py` (generation update) | Send `cost_details={"total": cost_usd}` when it is set. |
| `infrastructure/tracing/attributes.py:9-26` | Replace `embedding.value` with the provider type and model per role. |
| `main.py:11-21` | `app.include_router(providers_router)`. |
| `rag-frontend` | See module 10. |

## Data Structures

### domain/providers/schemas.py
```python
class ProviderCapability(StrEnum):
    LLM = "llm"
    EMBEDDING = "embedding"
    DECISION = "decision"
    RERANK = "rerank"


class ProviderRole(StrEnum):
    LLM = "llm"
    JUDGE_LLM = "judge_llm"
    EMBEDDING = "embedding"
    DECISION = "decision"
    RERANK = "rerank"


ROLE_CAPABILITY: dict[ProviderRole, ProviderCapability]  # judge_llm -> LLM


class ProviderSelection(BaseModel):  # frozen, extra=forbid
    connection_id: str = Field(min_length=1, max_length=128)
    model: str = Field(min_length=1, max_length=256)


class ProviderSelections(BaseModel):  # frozen, extra=forbid
    llm: ProviderSelection | None = None
    judge_llm: ProviderSelection | None = None
    embedding: ProviderSelection | None = None
    decision: ProviderSelection | None = None
    rerank: ProviderSelection | None = None


class RoleProvenance(BaseModel):  # frozen
    role: ProviderRole
    connection_id: str
    provider_type: str
    model: str
    via_fallback: bool = False  # true when judge_llm uses llm, or rerank uses llm-listwise
```

### infrastructure/llm/schemas.py (additions)
```python
@dataclass(frozen=True)
class LLMUsage:
    prompt_tokens: int = 0
    completion_tokens: int = 0
    cost_usd: float | None = None  # new


@dataclass(frozen=True)
class DecisionQuestion:
    instructions: str
    criteria: dict[str, str]  # {"true": ..., "false": ...}
    type: Literal["noul"] = "noul"


@dataclass(frozen=True)
class DecisionResult:
    probabilities: dict[str, float]  # question_id -> noul in [0, 1]
    usage: LLMUsage
```

### infrastructure/llm/base.py (addition)
```python
class DecisionModel(Protocol):
    @property
    def model_name(self) -> str: ...
    def decide(
        self, state: dict[str, object], questions: dict[str, DecisionQuestion]
    ) -> DecisionResult: ...
```

### domain/core/schemas.py (changes)
- Delete `EmbeddingOption`.
- `TokenUsage` gains `cost_usd: float | None = None`. When summing, the cost is unknown if any part's cost is `None` and its token count is above zero.
- `RAGResult` gains `providers_used: list[RoleProvenance] = Field(default_factory=list)`. `model: str` stays (the chat model) so existing history keeps parsing.

### infrastructure/providers/catalog.py
```python
class ProviderType(StrEnum):
    OPENROUTER = "openrouter"
    OPENAI = "openai"
    ...
    LOCAL = "local"


class CredentialFieldKind(StrEnum):
    TEXT = "text"
    SECRET = "secret"
    URL = "url"
    JSON_SECRET = "json_secret"


@dataclass(frozen=True)
class CredentialFieldSpec:
    name: (
        str  # "api_key", "api_base", "api_version", "aws_access_key_id", "vertex_credentials", ...
    )
    label: str
    kind: CredentialFieldKind
    required: bool
    environment_variable: str | None  # native env name for this field
    placeholder: str | None = None


@dataclass(frozen=True)
class ProviderTypeSpec:
    provider_type: ProviderType
    display_name: str
    litellm_prefix: str | None  # "openai", "anthropic", "bedrock", "hosted_vllm"...; None for local
    capabilities: frozenset[ProviderCapability]
    user_selectable_capabilities: bool  # True for openai_compatible / anthropic_compatible
    credential_fields: tuple[CredentialFieldSpec, ...]
    environment_activation_variable_sets: tuple[
        tuple[str, ...], ...
    ]  # any set fully present → env:<type> discovered
    litellm_prefix_by_capability: Mapping[
        ProviderCapability, str
    ]  # overrides litellm_prefix per capability
    supports_live_model_listing: bool
    litellm_model_cost_provider: (
        str | None
    )  # value of model_cost[...]["litellm_provider"] used for curated lists
    documentation_url: str
```

### infrastructure/providers/schemas.py
```python
class ConnectionSource(StrEnum):
    ENVIRONMENT = "environment"
    USER = "user"
    BUILTIN = "builtin"


class ConnectionState(StrEnum):
    UNVERIFIED = "unverified"
    OK = "ok"
    DEGRADED = "degraded"
    FAILING = "failing"
    LOCKED = "locked"


class CapabilityCheck(BaseModel):  # frozen
    capability: ProviderCapability
    succeeded: bool
    model: str | None
    latency_ms: float | None
    error: str | None  # redacted


class ConnectionStatus(BaseModel):  # frozen
    state: ConnectionState
    checked_at: datetime | None
    checks: list[CapabilityCheck] = []


class ProviderConnection(BaseModel):  # frozen; NO secret values
    connection_id: str
    provider_type: ProviderType
    display_name: str
    source: ConnectionSource
    enabled_capabilities: frozenset[ProviderCapability]
    settings: dict[
        str, str
    ]  # non-secret fields: api_base, api_version, aws_region_name, vertex_project...
    secret_hints: dict[str, str]  # field -> masked hint
    revision: str
    created_at: datetime | None
    updated_at: datetime | None


@dataclass(frozen=True)
class ConnectionCredentials:  # internal only, never serialized
    connection: ProviderConnection
    secret_values: dict[str, SecretStr]
```

### SQLite schema (`infrastructure/providers/schema.sql`)
```sql
CREATE TABLE IF NOT EXISTS provider_connections (
    connection_id TEXT PRIMARY KEY,
    provider_type TEXT NOT NULL,
    display_name TEXT NOT NULL,
    enabled_capabilities TEXT NOT NULL,     -- JSON array
    settings TEXT NOT NULL,                 -- JSON object, non-secret
    secret_hints TEXT NOT NULL,             -- JSON object
    encrypted_secrets BLOB,                 -- Fernet token; NULL when no secrets
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS provider_connection_status (
    connection_id TEXT PRIMARY KEY,         -- any source, including env:* and builtin:local
    state TEXT NOT NULL,
    checked_at TEXT,
    checks TEXT NOT NULL                    -- JSON array of CapabilityCheck
);
CREATE TABLE IF NOT EXISTS provider_role_defaults (
    role TEXT PRIMARY KEY CHECK (role IN ('llm','judge_llm','embedding','decision','rerank')),
    connection_id TEXT NOT NULL,
    model TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
```

### application/providers/resolution.py
```python
@dataclass(frozen=True)
class ResolvedRoleKey:
    connection_id: str
    revision: str
    model: str
    via_fallback: bool = False


@dataclass(frozen=True)
class ResolvedProvidersKey:  # hashable lru_cache key
    llm: ResolvedRoleKey
    judge_llm: ResolvedRoleKey
    embedding: ResolvedRoleKey
    rerank: ResolvedRoleKey | None  # None => llm-listwise on llm
    decision: ResolvedRoleKey | None


@dataclass(frozen=True)
class ResolvedProviders:
    key: ResolvedProvidersKey
    provenance: tuple[RoleProvenance, ...]
```

### Local model catalog (`infrastructure/providers/local_models.py`)
```python
@dataclass(frozen=True)
class LocalModelSpec:
    model_id: str  # HF repo id
    capability: ProviderCapability  # EMBEDDING or RERANK
    display_name: str
    dimensions: int | None  # None for rerankers
    max_sequence_tokens: int
    approximate_size_megabytes: int
    languages: str  # "multilingual" | "english"
    license: str
    description: str
    query_prompt_name: str | None = None  # Qwen3: "query"
    query_prefix: str | None = None  # e5: "query: ", nomic: "search_query: "
    document_prefix: str | None = None  # e5: "passage: ", nomic: "search_document: "
    requires_remote_code: bool = False  # nomic, gte-multilingual
```

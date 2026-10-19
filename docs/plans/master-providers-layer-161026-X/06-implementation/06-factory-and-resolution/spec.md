# Provider Factory, Connection Service & Role Resolution Implementation

## Overview

This module has three parts:
- **`ProviderConnectionService`** merges the builtin, env and stored connections. It handles CRUD, status, connection tests, role defaults and model listing.
- **`ProviderFactory`** builds adapters and caches them by revision.
- **`ProviderSelectionResolver`** turns the `ProviderSelections` of a request into `ResolvedProviders`.

## Files to Modify/Create

- `application/providers/__init__.py` (new): empty.
- `application/providers/schemas.py` (new): API-facing models: `ProviderTypeView`, `CredentialFieldView`, `ProviderConnectionView`, `CreateProviderConnectionRequest`, `UpdateProviderConnectionRequest`, `ConnectionTestRequest`, `ProviderModelOption`, `RoleDefaultsView`, `UpdateRoleDefaultsRequest`.
- `application/providers/errors.py` (new): re-export nothing. The errors are defined in `infrastructure/providers/errors.py` and `domain/providers/errors.py`; import them from there.
- `application/providers/service.py` (new): `ProviderConnectionService`.
- `application/providers/factory.py` (new): `ProviderFactory`.
  - It sits in application, not infrastructure, because it combines adapters with tracing and the connection service.
  - Infrastructure must not import application.
- `application/providers/resolution.py` (new): `ResolvedRoleKey`, `ResolvedProvidersKey`, `ResolvedProviders` and `ProviderSelectionResolver`.
- `application/providers/model_listing.py` (new): `list_models(credentials, capability, *, live: bool) -> list[ProviderModelOption]`.
- `application/providers/connection_testing.py` (new): `test_connection(credentials, factory, models: dict[ProviderCapability, str]) -> ConnectionStatus`.

## Implementation Guidelines

### Request models (`application/providers/schemas.py`)
```python
class CreateProviderConnectionRequest(BaseModel):  # frozen, extra=forbid
    provider_type: ProviderType
    display_name: str = Field(min_length=1, max_length=80)
    enabled_capabilities: list[ProviderCapability] = Field(min_length=1)
    settings: dict[str, str] = {}  # non-secret credential fields only
    secrets: dict[str, SecretStr] = {}  # secret / json_secret fields only


class UpdateProviderConnectionRequest(BaseModel):  # frozen, extra=forbid; every field optional
    display_name: str | None = None
    enabled_capabilities: list[ProviderCapability] | None = None
    settings: dict[str, str] | None = None  # full replacement of non-secret fields when present
    secrets: dict[str, SecretStr | None] | None = (
        None  # per-field: value = replace, null = clear (optional fields only), absent = keep
    )


class ProviderConnectionView(BaseModel):  # frozen; response
    connection_id: str
    provider_type: ProviderType
    provider_display_name: str
    display_name: str
    source: ConnectionSource
    editable: bool
    capabilities: list[ProviderCapability]  # spec capabilities
    enabled_capabilities: list[ProviderCapability]
    settings: dict[str, str]
    secret_hints: dict[str, str]
    status: ConnectionStatus
    default_for_roles: list[ProviderRole]
    created_at: datetime | None
    updated_at: datetime | None


class ProviderModelOption(BaseModel):  # frozen
    model: str  # bare id to send back in ProviderSelection.model
    capability: ProviderCapability
    source: Literal["catalog", "live", "local"]
    context_window_tokens: int | None = None
    input_cost_per_million_tokens: float | None = None
    output_cost_per_million_tokens: float | None = None
    supports_tool_calling: bool | None = None
    downloaded: bool | None = None  # local only


class RoleDefaultsView(BaseModel):
    defaults: dict[ProviderRole, ProviderSelection | None]
    sources: dict[ProviderRole, Literal["user", "environment", "fallback", "none"]]
```

### ProviderConnectionService (key methods)
```python
class ProviderConnectionService:
    def __init__(self, *, settings: Settings, store: ProviderConnectionStore, cipher: SecretCipher | None,
                 environment_connections: list[ConnectionCredentials], local_models: LocalModelManager) -> None: ...

    @property
    def secrets_storage_available(self) -> bool: return self._cipher is not None

    def list_connections(self) -> list[ProviderConnectionView]          # builtin, then env sorted by type, then user sorted by display_name
    def get_credentials(self, connection_id: str) -> ConnectionCredentials  # decrypts on demand; raises Unknown/SecretDecryption/ProviderSecretsUnavailable
    def get_connection(self, connection_id: str) -> ProviderConnection    # no secrets; LOCKED status when cipher missing and row has secrets
    def create_connection(self, request) -> ProviderConnectionView
    def update_connection(self, connection_id, request) -> ProviderConnectionView   # ReadOnlyConnectionError for env:/builtin:
    def delete_connection(self, connection_id) -> None                              # ReadOnlyConnectionError for env:/builtin:
    def save_status(self, connection_id, status) -> None
    def role_defaults(self) -> RoleDefaultsView
    def update_role_defaults(self, request) -> RoleDefaultsView          # validates each selection like the resolver does
    def rotate_secrets(self) -> int                                      # startup; returns rows rotated
```
Validation when creating or updating:
1. `spec = provider_type_spec(request.provider_type)`. `local` cannot be created; it raises `InvalidProviderConfigurationError`.
2. `enabled_capabilities` must be a subset of `spec.capabilities`, unless `spec.user_selectable_capabilities` is set, in which case the user picks from `spec.capabilities` anyway. Both cases come down to a subset check.
3. Keys in `settings` must be non-secret `CredentialFieldSpec.name`s, and keys in `secrets` must be secret or json_secret names. Any unknown key fails validation.
4. Every required field must be present after the merge with the stored values.
5. URL fields are validated (module 05 rule). `vertex_credentials` must parse as JSON with `type == "service_account"`.
6. If any secret is present and `self._cipher is None`, raise `ProviderSecretsUnavailableError`.
7. `connection_id = f"usr_{uuid4().hex}"`. Encrypt with `cipher.encrypt(connection_id, plaintext_secrets)` and compute `secret_hints` with `mask_secret`.
8. `updated_at = datetime.now(UTC)`. The revision is derived from it, which invalidates the factory cache.

Status rules:
- `builtin:local`: `OK` when at least one local model is downloaded, otherwise `UNVERIFIED`. Checks are left empty.
- A stored connection with `encrypted_secrets` while the cipher is `None`: `LOCKED`.
- Otherwise: the stored status, or `UNVERIFIED` when none is stored.

### ProviderFactory (orientative)
```python
@dataclass(frozen=True)
class AdapterKey:
    connection_id: str; revision: str; capability: ProviderCapability; model: str

class ProviderFactory:
    MAX_CACHED_ADAPTERS = 64
    def __init__(self, *, connections: ProviderConnectionService, tracing: TracingRuntime, settings: Settings) -> None:
        self._cache: OrderedDict[AdapterKey, object] = OrderedDict(); self._lock = threading.Lock()

    def chat(self, key: ResolvedRoleKey) -> LLMProvider
    def embeddings(self, key: ResolvedRoleKey) -> EmbeddingProvider
    def reranker(self, key: ResolvedRoleKey) -> Reranker
    def decision_model(self, key: ResolvedRoleKey) -> DecisionModel

    def _get_or_build(self, adapter_key: AdapterKey, build: Callable[[], T]) -> T:
        with self._lock:
            if adapter_key in self._cache:
                self._cache.move_to_end(adapter_key); return self._cache[adapter_key]
        adapter = build()                         # build outside the lock (local models can be slow)
        with self._lock:
            self._cache[adapter_key] = adapter; self._cache.move_to_end(adapter_key)
            while len(self._cache) > self.MAX_CACHED_ADAPTERS: self._cache.popitem(last=False)
        return adapter
```
- Each `build` closure calls `connections.get_credentials(connection_id)`, checks that `revision` still matches (otherwise it raises `UnknownProviderConnectionError`), and dispatches on capability and `provider_type`:
  - `local` + embedding → `LocalEmbeddings` from `local_model_spec(model)`, or a free-text id with default prefixes and no remote code;
  - `local` + rerank → `LocalCrossEncoderReranker`;
  - any other type → `LiteLLMChat`, `LiteLLMEmbeddings`, `LiteLLMReranker` or `LiteLLMDecisionModel`, built with `build_litellm_arguments(...)`.
- Wrap with tracing: `TracingLLMProvider`, `TracingEmbeddingProvider`, `TracingReranker` or `TracingDecisionModel`.
- `reranker(key)` with `key.via_fallback=True` (llm-listwise) returns `LLMListwiseReranker(self.chat(key))`. Import it from `domain/reranking/llm_reranker.py`.
- Add `evict_connection(connection_id)`, which drops every key for that id. The service calls it on update and delete, which frees memory early (correctness already comes from the revision).

### ProviderSelectionResolver
```python
class ProviderSelectionResolver:
    def __init__(self, *, connections: ProviderConnectionService, settings: Settings) -> None: ...

    def resolve(self, selections: ProviderSelections) -> ResolvedProviders:
        llm = self._required(ProviderRole.LLM, selections.llm)
        embedding = self._required(ProviderRole.EMBEDDING, selections.embedding)
        judge_llm = self._optional(ProviderRole.JUDGE_LLM, selections.judge_llm) or replace(llm, via_fallback=True)
        rerank = self._optional(ProviderRole.RERANK, selections.rerank)       # None => llm-listwise on llm
        decision = self._optional(ProviderRole.DECISION, selections.decision)
        ...build provenance (rerank None => RoleProvenance(role=RERANK, connection_id=llm..., model=llm.model, via_fallback=True))

    def resolve_embedding(self, selection: ProviderSelection | None) -> ResolvedRoleKey   # for kb/index/preview routes
```
`_selection_for(role, explicit)` tries these in order and returns the first `ProviderSelection` it finds:
1. `explicit`;
2. `connections.role_defaults()` for a stored user default;
3. the env default.

The env default is built as follows:
- The connection is `getattr(settings, f"{role_setting_prefix}_connection_id")` or `settings.default_connection_id`.
- The model is `chat_model`, `judge_model`, `embedding_model`, `decision_model` or `rerank_model`.
- The role prefixes are: llm → `chat`, judge_llm → `judge`, embedding → `embedding`, decision → `decision`, rerank → `rerank`.
- If the model string is empty, there is no env default.
- If the env default connection does not exist (for example, `OPENROUTER_API_KEY` is unset, so `env:openrouter` is missing), treat the role as having no env default. This is not an error.
- Judge exception: if neither `judge_connection_id` nor a stored judge default is set, use `llm`'s connection with `judge_model`.

`_validate(role, selection) -> ResolvedRoleKey` checks four things:
1. The connection exists (`UnknownProviderConnectionError`).
2. Its status is not `LOCKED` (`ProviderSecretsUnavailableError`).
3. `ROLE_CAPABILITY[role]` is in `enabled_capabilities`. For the rerank role with only `llm` enabled, return the key with `via_fallback=True` instead. Otherwise raise `CapabilityNotEnabledError`.
4. A local model must be downloaded (`LocalModelNotDownloadedError`).

`_required(role, ...)` raises `MissingProviderRoleError(role)` when nothing resolves.

### Model listing
- **Catalog source:** iterate `litellm.model_cost.items()`. Keep entries where `info.get("litellm_provider") == spec.litellm_model_cost_provider` and `info.get("mode")` matches the capability:
  - llm → `chat`
  - embedding → `embedding`
  - rerank → `rerank`
  - decision → the catalog has none; list nothing, and the UI uses free text, prefilled with `settings.decision_model` for openrouter.

  Strip the provider prefix to get the bare id. Map these fields: `max_input_tokens` → `context_window_tokens`, `input_cost_per_token * 1e6` → `input_cost_per_million_tokens`, and `supports_function_calling` → `supports_tool_calling`.
- **Live source:** only when `live=True` and `spec.supports_live_model_listing`. Call `litellm.get_valid_models(check_provider_endpoint=True, custom_llm_provider=prefix, api_key=..., api_base=...)` inside try/except. On failure, log `provider_live_model_listing_failed` with the connection_id and return the catalog list only.
- **Local source:** `LocalModelManager.list_models(capability)` with `downloaded` set.
- De-duplicate by `model`. The order is live, then catalog, then alphabetical.

### Connection testing
For each enabled capability:
- Pick the model: the request's model for that capability, else the stored role default when it points at this connection, else the role's env default model when it points at this connection.
- If no model is found and the type supports live listing, run the live listing and treat success as an authentication check. The check records `model=None`.
- Otherwise record the check as skipped: `succeeded=False` with `error="no model to test; choose one"`.

The probe per capability:

| Capability | Probe |
|---|---|
| llm | `chat.complete([{"role": "user", "content": "ping"}])`. Pass `max_tokens=1` through an optional `generation_options` dict on `LiteLLMChat._request`, used only by the tester. |
| embedding | `embed_query("ping")` |
| rerank | rerank `"ping"` over two dummy chunks |
| decision | `decide({"text": "ping"}, {"is_ping": DecisionQuestion(instructions="Is the text 'ping'?", criteria={"true": "yes", "false": "no"})})` |

The overall state is `OK` when every check succeeded, `FAILING` when none did, and `DEGRADED` otherwise. Errors are redacted. Bypass the adapter cache for tests: build fresh, untraced adapters so a broken adapter never stays cached.

## Dependencies

Modules 02, 03, 04 and 05, plus module 07 (`LocalModelManager`).

## Integration Notes

`composition.py` (module 09) builds these singletons:
- `get_provider_connection_service()`
- `get_provider_factory()`
- `get_provider_selection_resolver()`

All three are `@lru_cache`. The service is the single source of truth for the API (module 08) and for the workflow dependencies (module 09).

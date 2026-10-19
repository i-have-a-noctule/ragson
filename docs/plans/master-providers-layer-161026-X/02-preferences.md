# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Control pleno
- **Detail Level**: Neutral (snippets are orientative; implementer decides final code)

## 💬 Q&A and Rationale

### 🏷️ Provider model

**Q:** Memory says all hosted models must go through OpenRouter. How does that fit multi-vendor?
**A:** Multi-vendor, OpenRouter default.
**Decision:** Direct vendor providers are first-class. `env:openrouter` is the default connection for every role, so behavior with only `OPENROUTER_API_KEY` set is unchanged. Memory updated.
**Rejected:** OpenRouter-only, because it contradicts the request.

**Q:** How is a configured provider modeled?
**A:** Many connections per type.
**Decision:** `ProviderType` comes from the catalog. A `ProviderConnection` is a configured instance with an `id`, `display_name`, `source` and credentials. Workflows reference `connection_id`.
**Rejected:** One configuration per type, because the compatible types need many endpoints.

**Q:** How does a workflow choose the model per role?
**A:** Inline connection + model per role.
**Decision:** `ProviderSelection{connection_id, model}` per role in requests. A missing role falls back to the default.
**Rejected:** Named profiles. They add extra surface and were not requested.

**Q:** How are capabilities known?
**A:** Declared in the catalog; the user can narrow them.
**Decision:** `ProviderTypeSpec.capabilities` lists what a type supports. `ProviderConnection.enabled_capabilities` must be a subset of it. The compatible types let the user choose capabilities within the spec.
**Rejected:** Discovery from model metadata, because it breaks for custom endpoints.

### 🏷️ Secrets & storage

**Q:** Where are connections and secrets stored?
**A:** A separate SQLite file.
**Decision:** `data/providers.sqlite3`, configured by `Settings.provider_connections_database_path`. It uses raw `sqlite3` plus `schema.sql`, the same pattern as `infrastructure/history/sqlite_store.py`. File mode 0600.
**Rejected:** Reusing the existing SQLite file (it mixes secrets with history) and Postgres (too heavy).

**Q:** Encryption at rest?
**A:** MultiFernet.
**Decision:** `cryptography.fernet.MultiFernet` built from `PROVIDER_SECRETS_MASTER_KEYS` (comma-separated, first key is primary). Fernet has no associated data, so the plaintext is the JSON `{"connection_id": ..., "secrets": {...}}`. Decryption verifies that `connection_id` matches the row, which prevents ciphertext being swapped between rows. On startup, `rotate()` re-encrypts every row with the primary key.
**Rejected:** AES-GCM envelope (the user preferred simplicity) and OS keyring (doesn't work headless).

**Q:** What if the master key is missing?
**A:** Disable UI secret entry.
**Decision:** Env and builtin connections keep working. Creating or updating a user connection that needs secrets raises `ProviderSecretsUnavailableError`, which returns 409. User connections already stored stay listed with status `locked`. `GET /providers/types` returns `secrets_storage_available: false` so the UI can show a banner with the key-generation command.
**Rejected:** Auto-generating a key (a weak default) and refusing to start.

**Q:** How are secrets exposed after they are saved?
**A:** Write-only plus a masked hint.
**Decision:** Responses carry only `secret_hints: {field: "sk-…a1b2"}`, built from the first 3 and last 4 characters. A value under 12 characters shows only "set". Plaintext is never returned.

### 🏷️ Activation & access

**Q:** What if the same type is configured in env and in the UI?
**A:** Both coexist.
**Decision:** The env connection has id `env:<provider_type>`, is read-only and has `source="environment"`. User connections have id `usr_<uuid4 hex>`.

**Q:** Env naming?
**A:** Native vendor names.
**Decision:** `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `AZURE_API_KEY`, `AWS_*` and the rest (the full list is in the catalog spec). `OPENROUTER_API_KEY` is unchanged. Env values are read from `os.environ` merged over the values in `.env` (`dotenv_values`), because pydantic-settings does not export `.env` into `os.environ`.

**Q:** Protection for the management endpoints?
**A:** Admin token on write endpoints.
**Decision:** Every POST, PUT, PATCH and DELETE under `/providers` requires `Authorization: Bearer <ADMIN_API_TOKEN>`, compared with `hmac.compare_digest`. If `ADMIN_API_TOKEN` is unset, write endpoints return 503 `admin token not configured`. GET endpoints stay open and never contain secrets. The Astro dev proxy injects the token from the server-side `RAG_ADMIN_API_TOKEN`.

**Q:** Connection testing?
**A:** On demand, with the status stored.
**Decision:** `POST /providers/connections/{id}/test` runs one probe per enabled capability. The result is persisted in `provider_connection_status` for every source and also runs as a BackgroundTask after create or update.

### 🏷️ Roles & workflow semantics

**Q:** What does "decision provider" mean?
**A:** Native Decisions APIs only.
**Decision:** The `DecisionModel` port is implemented only by `LiteLLMDecisionModel` (via `litellm.systemone`). Capability `decision` exists only on the types LiteLLM supports for it: openrouter, openai, azure_ai, and openai_compatible (through `hosted_vllm`). It is consumed by `DecisionCorrectnessJudge` in evaluation.
**Rejected:** LLM-emulated decisions, and replacing judge_llm.

**Q:** Rerank role scope?
**A:** API, local and LLM backends.
**Decision:** The role can be backed by `LiteLLMReranker` (litellm.rerank), by `LocalCrossEncoderReranker` (the local provider), or by `LLMListwiseReranker` when the selected connection only has the `llm` capability.

**Q:** Embedding/collection identity?
**A:** Keep the model-name key.
**Decision:** `collection_name_for(knowledge_base_id, embedding_model_name, index_id)` is unchanged. Two values are added to the collection metadata: `embedding_provider_type` and `embedding_dimensions`. A mismatch in dimensions at query time raises `EmbeddingDimensionMismatchError`, which returns 409.
**Constraint:** `EmbeddingProvider.model_name` must stay the bare model id (`openai/text-embedding-3-small`, `BAAI/bge-m3`), not the LiteLLM-prefixed string, so existing collections keep resolving.

**Q:** Where do role defaults come from?
**A:** Env defaults, overridable in the UI.
**Decision:** A row stored in `provider_role_defaults` wins. Otherwise the default comes from Settings: `<role>_connection_id` or `default_connection_id`, combined with `chat_model`, `judge_model`, `embedding_model`, `decision_model` or `rerank_model`.

**Q:** Which openai version for litellm?
**A:** Downgrade openai to 2.x.
**Decision:** Run `uv add "litellm==1.105.1" "openai>=2.20,<3" "cryptography==50.0.2"`. Confirm `uv.lock` shows litellm 1.105.1, never 1.83.0.

**Q:** Jev adapter?
**A:** Move to `litellm.systemone`.
**Decision:** Delete `infrastructure/model_clients/jev_correctness_judge.py`.

**Q:** Where does the judge LLM come from?
**A:** An optional `judge_llm` slot.
**Decision:** `ProviderSelections.judge_llm`. When it is omitted, the role default applies. With no stored judge default and no `judge_connection_id` set, it falls back to the resolved `llm` selection, with the model from `judge_model` when that is set.

**Q:** What if a required role is missing?
**A:** Fall back, then return 422.
**Decision:** `rerank` falls back to `LLMListwiseReranker(llm)`. `judge_llm` falls back to `llm`. `decision` is optional: when it is absent, `correctness_judge` is `None` and `correctness_judge_configured=false`. `llm` and `embedding` raise `MissingProviderRoleError`, which returns 422 with the role named.

### 🏷️ Scope

**Q:** v1 catalog?
**A:** Broad set.
**Decision:** openrouter, openai, anthropic, gemini, xai, cerebras, groq, mistral, deepseek, together_ai, fireworks_ai, cohere, jina_ai, voyage, azure_openai, azure_ai, bedrock, vertex_ai, ollama, openai_compatible, anthropic_compatible, local.

**Q:** Model lists in the UI?
**A:** Curated, plus live discovery, plus free text.
**Decision:** The curated list comes from `litellm.model_cost`, filtered by `litellm_provider` and `mode`. Live discovery uses `litellm.get_valid_models(check_provider_endpoint=True, ...)` for types with `supports_live_model_listing`. The UI always accepts a custom model id.

**Q:** Cloud credentials from the UI?
**A:** Yes, explicit keys only.
**Decision:**
- **Bedrock:** access key, secret, optional session token, and region.
- **Vertex:** service-account JSON. It is validated to have `type == "service_account"` and is passed to LiteLLM as a dict.
- **Azure:** key, base and version.
- **Env-only:** `AWS_PROFILE` / `aws_profile_name`, web identity, and `GOOGLE_APPLICATION_CREDENTIALS` file paths. These are never accepted from the UI, because they carry file-read risk.

**Q:** Frontend?
**A:** Full: Providers section, role pickers and updated types.

**Q:** Local models?
**A:** Keep the current ones, add the English classics, add the multilingual and retrieval-tuned ones, and allow free-text HF ids. **Everything is downloaded only after the user confirms in the UI, and the UI must show the model's info first.**
**Decision:**
- `LocalModelManager` downloads explicitly through `huggingface_hub.snapshot_download`.
- Adapters load with `local_files_only=True` and never download implicitly. A model that is not downloaded raises `LocalModelNotDownloadedError`, which returns 409.
- For catalog entries, info comes from the curated catalog plus live HF metadata. Free-text ids go through an inspect step first.
- Free-text models never get `trust_remote_code=True`.
- Catalog entries that need remote code show a warning and require explicit confirmation (`accept_remote_code: true`).

**Q:** What happens to the `EmbeddingOption` request field?
**A:** Replaced, with no compatibility shim.

**Q:** Provenance and cost?
**A:** Both.
**Decision:**
- `RAGResult.providers_used: list[RoleProvenance]`.
- `TokenUsage.cost_usd: float | None`, plus `LLMUsage.cost_usd`.
- `UsagePayload.cost_usd` is sent to Langfuse.

### 🏷️ Agent-decided (no question asked)

- **Ports location.** The `LLMProvider`, `EmbeddingProvider` and new `DecisionModel` ports stay in `infrastructure/llm/base.py`, next to their siblings. Moving them to the domain is out of scope.
- **Package roles.** `infrastructure/llm/` keeps the model contracts: base, schemas, errors and json_output. `infrastructure/providers/` holds how models are reached.
- **Sync adapters.** Adapters stay synchronous, using `litellm.completion`, `embedding`, `rerank` and `systemone`, which matches the current Protocols and the `asyncio.to_thread` usage.
- **Retries.** Pass `num_retries=0` to LiteLLM and use our own retry helper: 3 attempts with exponential backoff on retryable errors.
- **LiteLLM runtime.** Set `LITELLM_LOCAL_MODEL_COST_MAP=True` and `LITELLM_LOCAL_ANTHROPIC_BETA_HEADERS=True` before the first import, append `localhost,127.0.0.1` to `NO_PROXY`, set `litellm.suppress_debug_info=True`, and never register LiteLLM callbacks (Langfuse is traced by our own wrappers).
- **Error redaction.** Adapters redact known secret values from error messages before raising.
- **User-supplied `api_base`.** It is accepted for the compatible, ollama and azure types (localhost is needed). Only the scheme is validated (`http`/`https`, no userinfo). The admin token is the access control.
- **Env setting renames.** `default_embedding` is replaced by `embedding_connection_id`. `jev_model` is renamed to `decision_model`, with `AliasChoices("DECISION_MODEL", "JEV_MODEL")`.

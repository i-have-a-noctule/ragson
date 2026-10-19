# Risks & Mitigations

## Technical Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| **Supply-chain compromise of LiteLLM.** Versions 1.82.7 and 1.82.8 were malicious in March 2026. | high | Pin exactly `==1.105.1`, commit the hash-locked `uv.lock`, use `uv sync --locked`, and review every lock diff that bumps litellm. |
| **uv silently backtracks to litellm 1.83.0** because of the openai<3 cap. | high | Use the exact pin, and check `uv.lock` after `uv add`. |
| **The openai 3 → 2 downgrade breaks other code.** | med | Only `OpenAI`, `APIError` and `ChatCompletionMessageToolCall` were used, and the adapters that used them are deleted. Grep for `from openai` after the change. |
| **Losing the master key makes stored secrets unreadable.** | med | Connections show as `LOCKED`, decryption failures return 503 with a clear message, and the user re-enters the secrets. Document the key in `.env.example`. Rotation goes through a comma-separated key list. |
| **Secret leakage through logs or error messages.** | high | `SecretStr` is used everywhere, every adapter error is redacted, LiteLLM callbacks stay empty (asserted), credential dicts are never logged, and 422 bodies are stripped of secret inputs. |
| **Global state in LiteLLM** (`num_retries` reset, cached httpx clients, proxy env read at first use). | med | Always pass `num_retries=0` with our own retries. Configure the runtime once, first thing in `lifespan`, before any call. Set `NO_PROXY` before the first client exists. |
| **The import cost (about 2 s, about 9 s cold)** slows startup and tests. | low | Import lazily through `get_litellm()` and warm it once in `lifespan`. |
| **Vertex `vertex_credentials` as a string is opened as a file path; `external_account` configs are followed.** | high | UI credentials are parsed into a dict, `type == "service_account"` is enforced, and paths and profiles are accepted from env only. |
| **A user-supplied `api_base` can be used for SSRF** (calls to internal hosts). | med | Writes are protected by the admin token, the scheme and userinfo are validated, and this is accepted as a local single-user tool. Revisit if the app is ever exposed beyond localhost. |
| **`trust_remote_code` models run arbitrary Python.** | high | Free-text HF ids never get it. Curated models that need it require explicit confirmation, which is persisted in a marker. `*.py` files are downloaded only when that confirmation is given. |
| **Unbounded memory from adapters cached per model** (local models are around 2 GB each). | med | LRU bound of 64 on the factory, `lru_cache(maxsize=32)` on the deps, and `evict_connection` on update and delete. Several large local models loaded at once can still exhaust RAM (the Docker VM has 4 GB); log the model loads. |
| **The revision-keyed cache serves stale credentials** if the clock is equal across two quick edits. | low | The revision uses microsecond `updated_at.isoformat()`, and `evict_connection` runs on every update as well. |

## Integration Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| **Breaking request change** (`embedding` → `providers`) with `extra="forbid"`. | high | The frontend never sent `embedding`. Ship the backend and frontend together. Other clients (scripts, tests) must update. |
| **Existing Chroma collections stop resolving** if `model_name` changes format. | high | Contract: `model_name` is the bare id with no LiteLLM prefix. Parity check: only `OPENROUTER_API_KEY` set gives the same collection names. |
| **`BAAI/bge-m3` and `Qwen3` already in the HF cache would be treated as "not downloaded".** | med | `adopt_existing_cache()` writes markers for curated models that are already cached. |
| **Bootstrap crashes when no embedding default resolves** (no OpenRouter key). | med | Bootstrap catches the resolution errors and logs `bootstrap_skipped_no_embedding_provider`. |
| **Jev parity after moving to `litellm.systemone`** (request body, timeout). | med | Research confirmed the body is identical. Keep the 30 s timeout. `CorrectnessJudgeError` handling in `domain/evaluation/service.py` is unchanged. |
| **Langfuse double tracing** if a LiteLLM callback is ever registered. | low | Startup asserts that the callbacks are empty. |
| **Frontend WIP** (uncommitted App.tsx and sections) conflicts with the new work. | med | Build on top of the WIP and never revert it. Review `git status` in rag-frontend before starting module 10. |
| **The admin token is configured only on the backend**, so frontend writes fail. | low | The UI banner, from `admin_token_configured` plus the 401 detail, tells the user to set `RAG_ADMIN_API_TOKEN`. |

## Edge Cases Identified

- **Env connection disappears at restart** (key removed) while a stored role default references it: the resolver treats the default as invalid and raises 422, and `GET /providers/defaults` reports the role's source as `none`. The UI highlights the broken default.
- **Deleting a user connection referenced by role defaults:** the store deletes those default rows in the same transaction. Running jobs keep their already-built adapters.
- **Deleting a local model referenced by a role default:** returns 409.
- **Rerank selected on a connection with only `llm`:** llm-listwise is used and the provenance records `via_fallback=true`.
- **`openai_compatible` with no API key:** `api_key="not-needed"` is sent, because the OpenAI SDK rejects an empty key.
- **A model id typed with the LiteLLM prefix already included** (`openrouter/openai/x`): the prefix is not added twice, and `model_name` keeps what the user typed. Document in the UI that bare ids are preferred.
- **Embedding dimension mismatch** (same model name from two providers with different dimensions): 409 at query time, and ingestion refuses without `rebuild`.
- **Download requested twice:** the registry returns the running download (idempotent).
- **Disk fills during a download:** the task fails, the state is `FAILED` with the error, and the partial blobs stay in the HF cache. The user can delete them through DELETE, which removes them via `scan_cache_dir`.
- **Master keys rotated:** `rotate_all()` at startup re-encrypts every row with the primary key. Once it has run, the old key can be removed.
- **A cost of 0.0 for an unmapped model** is reported as `null`, never as $0.
- **Decision role selected but the connection lacks the `decision` capability:** 422.
- **A batch job with many strategies:** providers are resolved once per job, not once per run, so all runs share the same adapters and the same provenance.

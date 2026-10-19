# Dependencies & Settings Implementation

## Overview

Add `litellm`, `cryptography` and the openai downgrade. Extend `Settings` with the provider settings, then remove or rename the settings the providers layer replaces.

## Files to Modify/Create

- `pyproject.toml` and `uv.lock`: change them only through `uv add`.
- `config.py`, `Settings` (`config.py:8-59`): add, remove and rename fields as listed below.
- `.env.example`: document the new variables. Comments stay in Spanish, matching the file. The working tree already has a one-line change at line 24; keep it.
- `infrastructure/llm/openrouter_connection.py`: delete it later, in module 05, once nothing imports it.

## Implementation Guidelines

### 1. Dependencies
```bash
uv add "litellm==1.105.1" "openai>=2.20,<3" "cryptography==50.0.2"
grep -n -A1 'name = "litellm"' uv.lock   # must show version = "1.105.1"
grep -n -A1 'name = "openai"' uv.lock    # must show 2.x
```
If the resolver refuses, stop and report. Never loosen the litellm pin.

### 2. Settings changes (orientative)
```python
class Settings(BaseSettings):
    ...
    openrouter_api_key: str = ""  # unchanged (also discovered as env:openrouter)

    # Role defaults (env layer). Connection ids follow "env:<type>" / "builtin:local" / "usr_<hex>".
    default_connection_id: str = "env:openrouter"
    chat_connection_id: str | None = None
    judge_connection_id: str | None = None
    embedding_connection_id: str | None = None  # replaces default_embedding
    decision_connection_id: str | None = None
    rerank_connection_id: str | None = None

    chat_model: str = "openai/gpt-6-luna"  # unchanged
    judge_model: str = "openai/gpt-6-luna"  # unchanged
    embedding_model: str = "openai/text-embedding-3-small"  # unchanged
    decision_model: str = Field(
        default="typesafe/jev-1.14",
        validation_alias=AliasChoices("DECISION_MODEL", "JEV_MODEL", "decision_model"),
    )
    rerank_model: str = ""  # empty => no env rerank default (llm-listwise fallback)
    embedding_batch_size: int = 64  # unchanged

    # Provider storage & security
    provider_connections_database_path: Path = Path("./data/providers.sqlite3")
    provider_secrets_master_keys: SecretStr | None = (
        None  # comma-separated Fernet keys, first = primary
    )
    admin_api_token: SecretStr | None = None
    provider_request_timeout_seconds: float = 120.0
    provider_max_attempts: int = Field(default=3, ge=1, le=10)
```
- Remove `default_embedding` (`config.py:19`).
- Remove `jev_model` (`config.py:53`) and update every reader to use `decision_model`. Run `grep -rn "jev_model\|default_embedding" --include=*.py .` to find them.
- `populate_by_name=True` already exists, so `AliasChoices` must include the field name itself, exactly like the Langfuse fields at `config.py:39-50`.
- Do **not** add the vendor keys (`OPENAI_API_KEY` and the rest) to `Settings`. Environment discovery (module 04) reads them dynamically through the catalog.

### 3. .env.example additions (Spanish comments)
```dotenv
# --- Proveedores ---------------------------------------------------------
# Conexión por defecto para todos los roles (env:<tipo> | builtin:local | usr_<id>)
DEFAULT_CONNECTION_ID=env:openrouter
# EMBEDDING_CONNECTION_ID=builtin:local
# DECISION_MODEL=typesafe/jev-1.14
# RERANK_MODEL=

# Claves nativas de cada proveedor (activan la conexión env:<tipo>)
# OPENAI_API_KEY=
# ANTHROPIC_API_KEY=
# GEMINI_API_KEY=
# XAI_API_KEY=
# CEREBRAS_API_KEY=
# GROQ_API_KEY=
# MISTRAL_API_KEY=
# DEEPSEEK_API_KEY=
# TOGETHERAI_API_KEY=
# FIREWORKS_AI_API_KEY=
# COHERE_API_KEY=
# JINA_AI_API_KEY=
# VOYAGE_API_KEY=
# AZURE_API_KEY= / AZURE_API_BASE= / AZURE_API_VERSION=
# AZURE_AI_API_KEY= / AZURE_AI_API_BASE=
# AWS_ACCESS_KEY_ID= / AWS_SECRET_ACCESS_KEY= / AWS_REGION_NAME=   (o AWS_PROFILE + AWS_REGION_NAME)
# VERTEXAI_PROJECT= / VERTEXAI_LOCATION=   (credenciales vía GOOGLE_APPLICATION_CREDENTIALS)
# OLLAMA_API_BASE=http://localhost:11434
# OPENAI_COMPATIBLE_API_BASE= / OPENAI_COMPATIBLE_API_KEY=
# ANTHROPIC_COMPATIBLE_API_BASE= / ANTHROPIC_COMPATIBLE_API_KEY=

# Cifrado de secretos configurados desde la UI (Fernet, separadas por coma; la primera es la activa)
# Generar: uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
# PROVIDER_SECRETS_MASTER_KEYS=
# Token requerido para endpoints de escritura /providers
# ADMIN_API_TOKEN=
# PROVIDER_CONNECTIONS_DATABASE_PATH=./data/providers.sqlite3
```
- Remove the old `DEFAULT_EMBEDDING` line and its comment. Change `JEV_MODEL` to `DECISION_MODEL` in the evaluation block (lines 75-88).

## Dependencies

None in this plan. This is the first module.

## Integration Notes

- Modules 04, 06 and 08 read `provider_connections_database_path`, `provider_secrets_master_keys` and `admin_api_token`.
- Module 06 reads every field ending in `*_connection_id` and `*_model` to build the env defaults.
- `tests/conftest.py:528` builds `Settings(...)` explicitly. Test updates are out of scope, but the implementer must keep the constructor kwargs valid (no removed field names).

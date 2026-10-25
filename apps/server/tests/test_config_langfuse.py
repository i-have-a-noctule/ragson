from rag_server.config import Settings

LANGFUSE_KEY_VARIABLES = (
    "LANGFUSE_PUBLIC_KEY",
    "LANGFUSE_SECRET_KEY",
    "LANGFUSE_INIT_PROJECT_PUBLIC_KEY",
    "LANGFUSE_INIT_PROJECT_SECRET_KEY",
)


def test_langfuse_keys_prefer_explicit_over_bootstrap_aliases(monkeypatch):
    monkeypatch.setenv("LANGFUSE_INIT_PROJECT_PUBLIC_KEY", "pk-lf-bootstrap")
    monkeypatch.setenv("LANGFUSE_INIT_PROJECT_SECRET_KEY", "sk-lf-bootstrap")

    alias_settings = Settings(_env_file=None)
    assert alias_settings.langfuse_public_key == "pk-lf-bootstrap"
    assert alias_settings.langfuse_secret_key == "sk-lf-bootstrap"

    monkeypatch.setenv("LANGFUSE_PUBLIC_KEY", "pk-lf-explicit")
    monkeypatch.setenv("LANGFUSE_SECRET_KEY", "sk-lf-explicit")
    explicit_settings = Settings(_env_file=None)
    assert explicit_settings.langfuse_public_key == "pk-lf-explicit"
    assert explicit_settings.langfuse_secret_key == "sk-lf-explicit"


def test_langfuse_defaults_to_disabled_keys_and_local_host(monkeypatch):
    for variable in LANGFUSE_KEY_VARIABLES:
        monkeypatch.delenv(variable, raising=False)
    monkeypatch.delenv("LANGFUSE_TRACING_ENABLED", raising=False)

    settings = Settings(_env_file=None)

    assert settings.langfuse_public_key == ""
    assert settings.langfuse_secret_key == ""
    assert settings.langfuse_tracing_enabled is True
    assert settings.langfuse_host == "http://localhost:3001"

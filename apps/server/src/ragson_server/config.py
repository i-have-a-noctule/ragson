import os
from pathlib import Path
from typing import Annotated, Literal

from dotenv import dotenv_values
from pydantic import AliasChoices, Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

from ragson_sdk.authoring.schemas import BundleComposerName
from ragson_sdk.chunking.schemas import ChunkerName
from ragson_sdk.integrations.chatgpt_plan.schemas import OPENAI_API_BASE
from ragson_sdk.tables.schemas import TabularStrategy

ENV_FILE = Path(".env")
MEBIBYTE = 1024 * 1024
MAXIMUM_CONCURRENT_RUNS = 16
MAXIMUM_PROVIDER_ATTEMPTS = 10


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        env_file_encoding="utf-8",
        # .env is a copy of .env.example, where an empty value means that nothing is set.
        env_ignore_empty=True,
        frozen=True,
        extra="ignore",
        populate_by_name=True,
    )

    environment: Literal["development", "production"] = "development"
    startup_banner: bool = True

    default_connection_id: str = "env:openrouter"
    chat_connection_id: str | None = None
    judge_connection_id: str | None = None
    enrichment_connection_id: str | None = None
    chunk_context_connection_id: str | None = None
    entity_extraction_connection_id: str | None = None
    vision_connection_id: str | None = None
    embedding_connection_id: str | None = None
    decision_connection_id: str | None = None
    routing_decision_connection_id: str | None = None
    rerank_decision_connection_id: str | None = None
    rerank_connection_id: str | None = "builtin:local"

    embedding_model: str = "openai/text-embedding-3-small"
    chat_model: str = "openai/gpt-6-luna"
    # Empty: the judge uses the LLM default model.
    judge_model: str = ""
    # Empty: query enrichment uses the LLM default model.
    enrichment_model: str = ""
    # Empty: the chunk contexts of an index use the LLM default model.
    chunk_context_model: str = ""
    # Empty: the facts of an entity graph come from the LLM default model.
    entity_extraction_model: str = ""
    # Empty: the vision parser reads pages with the LLM default model.
    vision_model: str = ""
    # OpenRouter alias that always points to the newest Jev release.
    decision_model: str = Field(
        default="~typesafe/jev-latest",
        validation_alias=AliasChoices("DECISION_MODEL", "JEV_MODEL", "decision_model"),
    )
    # Empty: routing and the decision reranker use the decision model.
    routing_decision_model: str = ""
    rerank_decision_model: str = ""
    rerank_model: str = "cross-encoder/ms-marco-MiniLM-L-6-v2"
    embedding_batch_size: int = 64
    embedding_max_concurrent_requests: int = Field(default=8, ge=1, le=64)
    embedding_batches_enabled: bool = True
    embedding_batch_min_chunks: int = Field(default=500, ge=1)
    embedding_batch_poll_interval_seconds: float = Field(default=30.0, gt=0)

    provider_connections_database_path: Path = Path("./data/providers.sqlite3")
    provider_secrets_master_keys: SecretStr | None = None
    admin_api_token: SecretStr | None = None
    auth_directory: Path = Path("./data/auth")
    session_signing_key: SecretStr | None = None
    session_lifetime_days: int = Field(default=7, ge=1, le=90)
    session_unremembered_hours: int = Field(default=24, ge=1, le=168)
    trusted_origins: tuple[str, ...] = ("http://localhost:5174", "http://127.0.0.1:5174")
    # Only a test points them at a stand-in for OpenAI.
    chatgpt_plan_api_base: str = OPENAI_API_BASE
    chatgpt_plan_auth_base: str = "https://auth.openai.com"
    opencode_go_api_base: str = "https://opencode.ai/inference/go"
    ollama_cloud_api_base: str = "https://ollama.com"
    models_dev_base: str = "https://models.dev"
    provider_request_timeout_seconds: float = Field(default=120.0, gt=0)
    provider_max_attempts: int = Field(default=3, ge=1, le=MAXIMUM_PROVIDER_ATTEMPTS)
    execution_random_seed: int = 20261016

    vector_store_connection_id: str | None = None
    database_connection_id: str | None = None
    graph_store_connection_id: str | None = None
    lexical_store_connection_id: str | None = None

    knowledge_bases_directory: Path = Path("./data/knowledge_bases")
    knowledge_base_uploads_directory: Path = Path("./data/knowledge_base_uploads")
    index_tables_directory: Path = Path("./data/index_tables")
    document_parses_directory: Path = Path("./data/document_parses")
    upload_max_file_bytes: int = Field(default=25 * MEBIBYTE, gt=0)
    upload_max_files: int = Field(default=50, ge=1)
    upload_max_total_bytes: int = Field(default=200 * MEBIBYTE, gt=0)
    default_bundle_composer: BundleComposerName = BundleComposerName.HYBRID_TOPIC
    default_tabular_strategy: TabularStrategy = TabularStrategy.TABLE_PROFILES
    # Small CPU-friendly model, so local clustering runs on a small server instance.
    authoring_embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    okf_import_max_files: int = Field(default=5000, ge=1)
    bootstrap_on_startup: bool = True
    test_connections_on_startup: bool = True
    warm_up_on_startup: bool = False
    local_model_idle_minutes: int = Field(default=10, ge=0)
    fetch_live_model_benchmarks: bool = True
    fetch_vercel_ai_gateway_catalog: bool = True
    fetch_subscription_model_catalog: bool = True
    model_catalog_refresh_hours: int = Field(default=24, ge=1)
    mcp_status_url: str = "http://127.0.0.1:8765"
    mcp_public_url: str = "http://localhost:8765/mcp"

    default_chunker: ChunkerName = ChunkerName.MARKDOWN_HEADINGS
    chunk_size_chars: int = 1200
    chunk_overlap_chars: int = 200

    hallucination_detector_model: str = "KRLabsOrg/lettucedect-v2-mmbert-base"
    evaluation_testsets_directory: Path = Path("./examples/testsets")
    history_database_path: Path = Path("./data/rag.sqlite3")
    lexical_store_path: Path = Path("./data/lexical.sqlite3")
    evaluation_maximum_hallucinated_fraction: float = Field(default=0.1, ge=0.0, le=1.0)
    evaluation_minimum_context_similarity: float = Field(default=0.3, ge=-1.0, le=1.0)
    evaluation_over_refusal_context_similarity: float = Field(default=0.5, ge=-1.0, le=1.0)
    evaluation_max_concurrent_runs: int = Field(default=8, ge=1, le=MAXIMUM_CONCURRENT_RUNS)
    provider_max_concurrent_runs_per_connection: int = Field(default=8, ge=1, le=64)

    agent_request_limit: int = Field(default=40, ge=1, le=500)
    agent_output_retries: int = Field(default=2, ge=0, le=5)
    testset_generation_max_cases: int = Field(default=80, ge=10, le=200)
    testset_generation_batch_size: int = Field(default=5, ge=1, le=10)
    testset_generation_top_up_rounds: int = Field(default=2, ge=0, le=5)
    testset_generation_concept_characters: int = Field(default=2500, ge=200)
    # A generation waits these seconds, one after the other, when a provider keeps
    # refusing a batch for its rate limit; () fails the batch at the first refusal.
    testset_generation_rate_limit_wait_seconds: tuple[
        Annotated[float, Field(ge=1, le=600)], ...
    ] = (15, 30, 60, 120)
    testset_upload_max_bytes: int = Field(default=5_000_000, ge=1)


def read_provider_environment(env_file: Path = ENV_FILE) -> dict[str, str]:
    file_values = {
        variable: variable_value
        for variable, variable_value in dotenv_values(env_file).items()
        if variable_value
    }
    process_values = {
        variable: variable_value
        for variable, variable_value in os.environ.items()
        if variable_value
    }
    return {**file_values, **process_values}

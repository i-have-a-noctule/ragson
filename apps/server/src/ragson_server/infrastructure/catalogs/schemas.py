from datetime import date
from enum import StrEnum
from typing import Literal

from pydantic import Field

from ragson_sdk.conversion.schemas import DocumentFormat
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.ingestion.index_options import DocumentParserName
from ragson_sdk.language_models.schemas import ToolChoice
from ragson_server.infrastructure.connections.schemas import (
    ConnectionCredentials,
    ConnectionTypeSpec,
    TypedConnection,
)


class ProviderType(StrEnum):
    OPENROUTER = "openrouter"
    VERCEL_AI_GATEWAY = "vercel_ai_gateway"
    OPENAI = "openai"
    CHATGPT_PLAN = "chatgpt_plan"
    OPENCODE_GO = "opencode_go"
    OLLAMA_CLOUD = "ollama_cloud"
    ANTHROPIC = "anthropic"
    GEMINI = "gemini"
    XAI = "xai"
    CEREBRAS = "cerebras"
    GROQ = "groq"
    MISTRAL = "mistral"
    DEEPSEEK = "deepseek"
    ZAI = "zai"
    TOGETHER_AI = "together_ai"
    FIREWORKS_AI = "fireworks_ai"
    COHERE = "cohere"
    JINA_AI = "jina_ai"
    VOYAGE = "voyage"
    TYPESAFE = "typesafe"
    AZURE_OPENAI = "azure_openai"
    AZURE_AI = "azure_ai"
    BEDROCK = "bedrock"
    VERTEX_AI = "vertex_ai"
    OLLAMA = "ollama"
    OPENAI_COMPATIBLE = "openai_compatible"
    ANTHROPIC_COMPATIBLE = "anthropic_compatible"
    LOCAL = "local"
    DOCLING = "docling"
    LLAMAPARSE = "llamaparse"
    AZURE_DOCUMENT_INTELLIGENCE = "azure_document_intelligence"


class ProviderCapability(StrEnum):
    LLM = "llm"
    EMBEDDING = "embedding"
    DECISION = "decision"
    RERANK = "rerank"
    DOCUMENT_PARSER = "document_parser"


LANGUAGE_MODEL_CAPABILITIES = frozenset({ProviderCapability.LLM, ProviderCapability.DECISION})


class InfrastructureType(StrEnum):
    CHROMA = "chroma"
    QDRANT = "qdrant"
    PGVECTOR = "pgvector"
    WEAVIATE = "weaviate"
    PINECONE = "pinecone"
    ELASTICSEARCH = "elasticsearch"
    OPENSEARCH = "opensearch"
    MILVUS = "milvus"
    LANCEDB = "lancedb"
    S3_VECTORS = "s3_vectors"
    SQLITE = "sqlite"
    POSTGRES = "postgres"
    NEO4J = "neo4j"
    MEMGRAPH = "memgraph"
    FALKORDB = "falkordb"
    LADYBUG = "ladybug"
    SQLITE_FTS5 = "sqlite_fts5"
    ELASTICSEARCH_BM25 = "elasticsearch_bm25"
    OPENSEARCH_BM25 = "opensearch_bm25"


class InfrastructureKind(StrEnum):
    VECTOR_STORE = "vector_store"
    DATABASE = "database"
    GRAPH_STORE = "graph_store"
    LEXICAL_STORE = "lexical_store"


LocalModelLanguages = Literal["multilingual", "english"]
LocalModelAccelerator = Literal["cpu_ok", "gpu_recommended"]
BenchmarkName = Literal[
    "mteb_retrieval",
    "ettin_rerank",
    "agentset_elo",
    "jevbench",
    "artificial_analysis_intelligence",
]


class SubscriptionPlan(FrozenModel):
    """A plan with a fixed price that pays for the calls of a provider type."""

    name: str
    usage_url: str
    # The use that the provider allows, when it is narrower than any API call.
    usage_rule: str | None = None
    usage_rule_url: str | None = None
    overage_note: str | None = None
    max_concurrent_runs: int | None = None


class ProviderTypeSpec(ConnectionTypeSpec):
    provider_type: ProviderType
    model_routing_prefix: str | None
    capabilities: frozenset[ProviderCapability]
    supports_live_model_listing: bool = False
    supports_embedding_batches: bool = False
    user_selectable_capabilities: bool = False
    # The provider issues the secrets of a connection, so no form can create one.
    signs_in_with_browser: bool = False
    subscription: SubscriptionPlan | None = None
    model_cost_providers: tuple[str, ...] = ()
    model_routing_prefix_by_capability: dict[ProviderCapability, str] = Field(default_factory=dict)
    openrouter_creator: str | None = None

    def model_routing_prefix_for(self, capability: ProviderCapability) -> str | None:
        return self.model_routing_prefix_by_capability.get(capability, self.model_routing_prefix)


class InfrastructureTypeSpec(ConnectionTypeSpec):
    infrastructure_type: InfrastructureType
    kind: InfrastructureKind
    server_product: str
    minimum_server_version: str | None = None
    user_creatable: bool = True


class LocalModelSpec(FrozenModel):
    model_id: str
    capability: ProviderCapability
    display_name: str
    dimensions: int | None
    max_sequence_tokens: int
    approximate_size_megabytes: int
    parameter_count: int
    estimated_memory_megabytes: int
    languages: LocalModelLanguages
    license: str
    description: str
    query_prompt_name: str | None = None
    query_prefix: str | None = None
    document_prefix: str | None = None
    requires_remote_code: bool = False
    # Late chunking averages token vectors, so it needs a model trained with mean pooling.
    supports_late_chunking: bool = False


class EmbeddingDimensionsSpec(FrozenModel):
    """The shorter sizes that a vendor documents for one or more models of the same size."""

    model_names: tuple[str, ...]
    full_size: int
    sizes: tuple[int, ...]
    documentation_url: str


class DocumentParserSpec(FrozenModel):
    parser: DocumentParserName
    label: str
    description: str
    formats: frozenset[DocumentFormat]
    # The first one is the default.
    models: tuple[str, ...] = ()
    is_paid: bool
    # None for a parser that needs no connection of its own.
    provider_type: ProviderType | None = None


class ProviderConnection(TypedConnection):
    provider_type: ProviderType
    enabled_capabilities: frozenset[ProviderCapability]


class InfrastructureConnection(TypedConnection):
    infrastructure_type: InfrastructureType
    kind: InfrastructureKind


ProviderCredentials = ConnectionCredentials[ProviderConnection]
InfrastructureCredentials = ConnectionCredentials[InfrastructureConnection]


class SubscriptionModelFacts(FrozenModel):
    """What a public list says about a model. None means that the list does not say it."""

    context_window_tokens: int | None = None
    input_cost_per_million_tokens: float | None = None
    output_cost_per_million_tokens: float | None = None
    cache_read_cost_per_million_tokens: float | None = None
    cache_write_cost_per_million_tokens: float | None = None
    supports_tool_calling: bool | None = None
    accepts_temperature: bool | None = None
    tool_choices: tuple[ToolChoice, ...] | None = None
    trains_on_data: bool | None = None


class SubscriptionModel(SubscriptionModelFacts):
    model_id: str
    capability: ProviderCapability


class ModelBenchmark(FrozenModel):
    name: BenchmarkName
    label: str
    value: float
    benchmark_version: str | None = None
    source_label: str
    source_url: str
    retrieved_on: date


class ModelBenchmarkSnapshot(FrozenModel):
    generated_on: date
    models: dict[str, ModelBenchmark]


class LocalModelHardware(FrozenModel):
    parameter_count: int
    estimated_memory_megabytes: int
    accelerator: LocalModelAccelerator
    is_estimated: bool = True


class OfficialBenchmarkName(StrEnum):
    MULTIHOP_RAG = "multihop_rag"
    FRAMES = "frames"


class BenchmarkSpec(FrozenModel):
    benchmark_id: OfficialBenchmarkName
    knowledge_base_id: str
    title: str
    description: str
    license: str
    attribution: str
    source_url: str
    documentation_url: str
    repository_id: str
    revision: str
    document_count: int
    case_count: int
    approximate_tokens: int
    download_bytes: int

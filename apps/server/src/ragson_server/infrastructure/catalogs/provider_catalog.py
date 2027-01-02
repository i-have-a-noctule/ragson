from collections.abc import Mapping
from types import MappingProxyType

from ragson_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderType,
    ProviderTypeSpec,
    SubscriptionPlan,
)
from ragson_server.infrastructure.connections.errors import UnknownConnectionTypeError
from ragson_server.infrastructure.connections.schemas import (
    CredentialFieldKind,
    CredentialFieldSpec,
)
from ragson_server.infrastructure.connections.vercel_ai_gateway_models import (
    VERCEL_AI_GATEWAY_API_BASE,
)

LLM = ProviderCapability.LLM
EMBEDDING = ProviderCapability.EMBEDDING
DECISION = ProviderCapability.DECISION
RERANK = ProviderCapability.RERANK
DOCUMENT_PARSER = ProviderCapability.DOCUMENT_PARSER

VERCEL_DOCUMENTED_API_KEY_VARIABLE = "AI_GATEWAY_API_KEY"
LITELLM_VERCEL_API_KEY_VARIABLE = "VERCEL_AI_GATEWAY_API_KEY"
VERCEL_OIDC_TOKEN_VARIABLE = "VERCEL_OIDC_TOKEN"


def api_key_field(
    environment_variable: str | None,
    *,
    required: bool = True,
    fallback_environment_variables: tuple[str, ...] = (),
) -> CredentialFieldSpec:
    return CredentialFieldSpec(
        name="api_key",
        label="API key",
        kind=CredentialFieldKind.SECRET,
        required=required,
        environment_variable=environment_variable,
        fallback_environment_variables=fallback_environment_variables,
    )


def api_base_field(
    environment_variable: str | None, *, required: bool, placeholder: str | None = None
) -> CredentialFieldSpec:
    return CredentialFieldSpec(
        name="api_base",
        label="API base URL",
        kind=CredentialFieldKind.URL,
        required=required,
        environment_variable=environment_variable,
        placeholder=placeholder,
    )


def model_ids_field(
    environment_variable: str,
    *,
    name: str = "models",
    label: str = "Language model ids",
    placeholder: str = "glm-5.4, glm-5.3-flash",
) -> CredentialFieldSpec:
    return CredentialFieldSpec(
        name=name,
        label=label,
        kind=CredentialFieldKind.MODEL_LIST,
        required=False,
        environment_variable=environment_variable,
        placeholder=placeholder,
    )


def model_prices_field(environment_variable: str) -> CredentialFieldSpec:
    return CredentialFieldSpec(
        name="model_prices",
        label="Model prices",
        kind=CredentialFieldKind.MODEL_PRICES,
        required=False,
        environment_variable=environment_variable,
        placeholder="glm-5.3-flash: 0.15 / 0.50",
    )


def _api_key_provider(
    provider_type: ProviderType,
    display_name: str,
    capabilities: frozenset[ProviderCapability],
    environment_variable: str,
    documentation_url: str,
    *,
    supports_live_model_listing: bool,
    supports_embedding_batches: bool = False,
    model_cost_providers: tuple[str, ...] | None = None,
    model_routing_prefix_by_capability: Mapping[ProviderCapability, str] | None = None,
    openrouter_creator: str | None = None,
) -> ProviderTypeSpec:
    return ProviderTypeSpec(
        provider_type=provider_type,
        display_name=display_name,
        model_routing_prefix=provider_type.value,
        capabilities=capabilities,
        credential_fields=(api_key_field(environment_variable),),
        environment_activation_variable_sets=((environment_variable,),),
        documentation_url=documentation_url,
        supports_live_model_listing=supports_live_model_listing,
        supports_embedding_batches=supports_embedding_batches,
        model_cost_providers=model_cost_providers or (provider_type.value,),
        model_routing_prefix_by_capability=dict(model_routing_prefix_by_capability or {}),
        openrouter_creator=openrouter_creator,
    )


OPENCODE_GO_PLAN_NAME = "OpenCode Go subscription"
OLLAMA_CLOUD_PLAN_NAME = "Ollama Cloud subscription"

_PROVIDER_SPECS: tuple[ProviderTypeSpec, ...] = (
    _api_key_provider(
        ProviderType.OPENROUTER,
        "OpenRouter",
        frozenset({LLM, EMBEDDING, DECISION, RERANK}),
        "OPENROUTER_API_KEY",
        "https://openrouter.ai/docs",
        supports_live_model_listing=True,
        supports_embedding_batches=True,
    ),
    ProviderTypeSpec(
        provider_type=ProviderType.CHATGPT_PLAN,
        display_name="ChatGPT subscription",
        model_routing_prefix=ProviderType.OPENAI.value,
        capabilities=frozenset({LLM}),
        credential_fields=(),
        environment_activation_variable_sets=(),
        documentation_url="https://developers.openai.com/siwc/token-sharing-open-source",
        supports_live_model_listing=True,
        signs_in_with_browser=True,
        subscription=SubscriptionPlan(
            name="ChatGPT subscription", usage_url="https://chatgpt.com/settings/usage"
        ),
        model_cost_providers=(ProviderType.OPENAI.value,),
    ),
    ProviderTypeSpec(
        provider_type=ProviderType.OPENCODE_GO,
        display_name="OpenCode Go",
        model_routing_prefix=ProviderType.OPENAI.value,
        capabilities=frozenset({LLM, EMBEDDING, DECISION}),
        credential_fields=(api_key_field("OPENCODE_API_KEY"),),
        environment_activation_variable_sets=(("OPENCODE_API_KEY",),),
        documentation_url="https://opencode.ai/docs/console/go/",
        supports_live_model_listing=True,
        model_routing_prefix_by_capability={DECISION: "hosted_vllm"},
        subscription=SubscriptionPlan(
            name=OPENCODE_GO_PLAN_NAME,
            usage_url="https://opencode.ai/console/go",
            usage_rule=(
                "OpenCode made Go for coding agents. It can limit your plan for other use."
            ),
            usage_rule_url="https://opencode.ai/docs/console/go/",
            overage_note="If Use balance is on in OpenCode, calls after the plan limit are paid.",
        ),
    ),
    ProviderTypeSpec(
        provider_type=ProviderType.OLLAMA_CLOUD,
        display_name="Ollama Cloud",
        model_routing_prefix=ProviderType.OPENAI.value,
        capabilities=frozenset({LLM, DECISION}),
        credential_fields=(api_key_field("OLLAMA_API_KEY"),),
        environment_activation_variable_sets=(("OLLAMA_API_KEY",),),
        documentation_url="https://docs.ollama.com/cloud",
        supports_live_model_listing=True,
        model_routing_prefix_by_capability={DECISION: "hosted_vllm"},
        subscription=SubscriptionPlan(
            name=OLLAMA_CLOUD_PLAN_NAME,
            usage_url="https://ollama.com/settings",
            overage_note=(
                "After the credits of your plan, Ollama uses the credits that you bought."
            ),
            max_concurrent_runs=3,
        ),
    ),
    ProviderTypeSpec(
        provider_type=ProviderType.VERCEL_AI_GATEWAY,
        display_name="Vercel AI Gateway",
        model_routing_prefix=ProviderType.VERCEL_AI_GATEWAY.value,
        capabilities=frozenset({LLM, EMBEDDING, RERANK}),
        credential_fields=(
            api_key_field(
                VERCEL_DOCUMENTED_API_KEY_VARIABLE,
                fallback_environment_variables=(
                    LITELLM_VERCEL_API_KEY_VARIABLE,
                    VERCEL_OIDC_TOKEN_VARIABLE,
                ),
            ),
            api_base_field(
                "VERCEL_AI_GATEWAY_API_BASE",
                required=False,
                placeholder=VERCEL_AI_GATEWAY_API_BASE,
            ),
        ),
        environment_activation_variable_sets=(
            (VERCEL_DOCUMENTED_API_KEY_VARIABLE,),
            (LITELLM_VERCEL_API_KEY_VARIABLE,),
            (VERCEL_OIDC_TOKEN_VARIABLE,),
        ),
        documentation_url="https://vercel.com/docs/ai-gateway",
        supports_live_model_listing=True,
        model_cost_providers=(ProviderType.VERCEL_AI_GATEWAY.value,),
    ),
    ProviderTypeSpec(
        provider_type=ProviderType.OPENAI,
        display_name="OpenAI",
        model_routing_prefix="openai",
        capabilities=frozenset({LLM, EMBEDDING, DECISION}),
        credential_fields=(
            api_key_field("OPENAI_API_KEY"),
            api_base_field("OPENAI_BASE_URL", required=False),
        ),
        environment_activation_variable_sets=(("OPENAI_API_KEY",),),
        documentation_url="https://platform.openai.com/docs",
        supports_live_model_listing=True,
        supports_embedding_batches=True,
        model_cost_providers=("openai",),
        openrouter_creator="openai",
    ),
    _api_key_provider(
        ProviderType.ANTHROPIC,
        "Anthropic",
        frozenset({LLM}),
        "ANTHROPIC_API_KEY",
        "https://docs.anthropic.com",
        supports_live_model_listing=True,
        openrouter_creator="anthropic",
    ),
    _api_key_provider(
        ProviderType.GEMINI,
        "Google AI Studio",
        frozenset({LLM, EMBEDDING}),
        "GEMINI_API_KEY",
        "https://ai.google.dev/gemini-api/docs",
        supports_live_model_listing=True,
        openrouter_creator="google",
    ),
    _api_key_provider(
        ProviderType.XAI,
        "xAI",
        frozenset({LLM}),
        "XAI_API_KEY",
        "https://docs.x.ai",
        supports_live_model_listing=True,
        openrouter_creator="x-ai",
    ),
    _api_key_provider(
        ProviderType.CEREBRAS,
        "Cerebras",
        frozenset({LLM}),
        "CEREBRAS_API_KEY",
        "https://inference-docs.cerebras.ai",
        supports_live_model_listing=False,
    ),
    _api_key_provider(
        ProviderType.GROQ,
        "Groq",
        frozenset({LLM}),
        "GROQ_API_KEY",
        "https://console.groq.com/docs",
        supports_live_model_listing=True,
    ),
    _api_key_provider(
        ProviderType.MISTRAL,
        "Mistral",
        frozenset({LLM, EMBEDDING, DOCUMENT_PARSER}),
        "MISTRAL_API_KEY",
        "https://docs.mistral.ai",
        supports_live_model_listing=True,
        openrouter_creator="mistralai",
    ),
    _api_key_provider(
        ProviderType.DEEPSEEK,
        "DeepSeek",
        frozenset({LLM}),
        "DEEPSEEK_API_KEY",
        "https://api-docs.deepseek.com",
        supports_live_model_listing=False,
        openrouter_creator="deepseek",
    ),
    _api_key_provider(
        ProviderType.ZAI,
        "Z.ai",
        frozenset({LLM}),
        "ZAI_API_KEY",
        "https://docs.z.ai",
        supports_live_model_listing=False,
        openrouter_creator="z-ai",
    ),
    _api_key_provider(
        ProviderType.TOGETHER_AI,
        "Together AI",
        frozenset({LLM, EMBEDDING, RERANK}),
        "TOGETHERAI_API_KEY",
        "https://docs.together.ai",
        supports_live_model_listing=True,
    ),
    _api_key_provider(
        ProviderType.FIREWORKS_AI,
        "Fireworks AI",
        frozenset({LLM, EMBEDDING, RERANK}),
        "FIREWORKS_AI_API_KEY",
        "https://docs.fireworks.ai",
        supports_live_model_listing=True,
    ),
    _api_key_provider(
        ProviderType.COHERE,
        "Cohere",
        frozenset({LLM, EMBEDDING, RERANK}),
        "COHERE_API_KEY",
        "https://docs.cohere.com",
        supports_live_model_listing=False,
        model_cost_providers=("cohere", "cohere_chat"),
        model_routing_prefix_by_capability={LLM: "cohere_chat"},
        openrouter_creator="cohere",
    ),
    _api_key_provider(
        ProviderType.JINA_AI,
        "Jina AI",
        frozenset({EMBEDDING, RERANK}),
        "JINA_AI_API_KEY",
        "https://jina.ai/embeddings",
        supports_live_model_listing=False,
    ),
    _api_key_provider(
        ProviderType.VOYAGE,
        "Voyage AI",
        frozenset({EMBEDDING, RERANK}),
        "VOYAGE_API_KEY",
        "https://docs.voyageai.com",
        supports_live_model_listing=False,
    ),
    _api_key_provider(
        ProviderType.TYPESAFE,
        "JEV by TypeSafe",
        frozenset({DECISION}),
        "TYPESAFE_API_KEY",
        "https://typesafe.ai",
        supports_live_model_listing=False,
        openrouter_creator="typesafe",
    ),
    ProviderTypeSpec(
        provider_type=ProviderType.AZURE_OPENAI,
        display_name="Azure OpenAI",
        model_routing_prefix="azure",
        capabilities=frozenset({LLM, EMBEDDING}),
        credential_fields=(
            api_key_field("AZURE_API_KEY"),
            api_base_field("AZURE_API_BASE", required=True),
            CredentialFieldSpec(
                name="api_version",
                label="API version",
                kind=CredentialFieldKind.TEXT,
                required=True,
                environment_variable="AZURE_API_VERSION",
            ),
        ),
        environment_activation_variable_sets=(
            ("AZURE_API_KEY", "AZURE_API_BASE", "AZURE_API_VERSION"),
        ),
        documentation_url="https://learn.microsoft.com/azure/ai-services/openai/",
        supports_embedding_batches=True,
        model_cost_providers=("azure",),
    ),
    ProviderTypeSpec(
        provider_type=ProviderType.AZURE_AI,
        display_name="Azure AI Foundry",
        model_routing_prefix="azure_ai",
        capabilities=frozenset({LLM, EMBEDDING, RERANK, DECISION}),
        credential_fields=(
            api_key_field("AZURE_AI_API_KEY"),
            api_base_field("AZURE_AI_API_BASE", required=True),
        ),
        environment_activation_variable_sets=(("AZURE_AI_API_KEY", "AZURE_AI_API_BASE"),),
        documentation_url="https://learn.microsoft.com/azure/ai-foundry/",
        model_cost_providers=("azure_ai",),
    ),
    ProviderTypeSpec(
        provider_type=ProviderType.BEDROCK,
        display_name="AWS Bedrock",
        model_routing_prefix="bedrock",
        capabilities=frozenset({LLM, EMBEDDING, RERANK}),
        credential_fields=(
            CredentialFieldSpec(
                name="aws_access_key_id",
                label="Access key id",
                kind=CredentialFieldKind.SECRET,
                required=True,
                environment_variable="AWS_ACCESS_KEY_ID",
            ),
            CredentialFieldSpec(
                name="aws_secret_access_key",
                label="Secret access key",
                kind=CredentialFieldKind.SECRET,
                required=True,
                environment_variable="AWS_SECRET_ACCESS_KEY",
            ),
            CredentialFieldSpec(
                name="aws_session_token",
                label="Session token",
                kind=CredentialFieldKind.SECRET,
                required=False,
                environment_variable="AWS_SESSION_TOKEN",
            ),
            CredentialFieldSpec(
                name="aws_region_name",
                label="Region",
                kind=CredentialFieldKind.TEXT,
                required=True,
                environment_variable="AWS_REGION_NAME",
                placeholder="us-east-1",
            ),
        ),
        environment_activation_variable_sets=(
            ("AWS_REGION_NAME", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"),
            ("AWS_REGION_NAME", "AWS_PROFILE"),
        ),
        documentation_url="https://docs.aws.amazon.com/bedrock/",
        model_cost_providers=("bedrock", "bedrock_converse"),
    ),
    ProviderTypeSpec(
        provider_type=ProviderType.VERTEX_AI,
        display_name="Google Vertex AI",
        model_routing_prefix="vertex_ai",
        capabilities=frozenset({LLM, EMBEDDING, RERANK}),
        credential_fields=(
            CredentialFieldSpec(
                name="vertex_project",
                label="Project id",
                kind=CredentialFieldKind.TEXT,
                required=True,
                environment_variable="VERTEXAI_PROJECT",
            ),
            CredentialFieldSpec(
                name="vertex_location",
                label="Location",
                kind=CredentialFieldKind.TEXT,
                required=True,
                environment_variable="VERTEXAI_LOCATION",
                placeholder="us-central1",
            ),
            CredentialFieldSpec(
                name="vertex_credentials",
                label="Service account JSON",
                kind=CredentialFieldKind.JSON_SECRET,
                required=True,
                environment_variable=None,
            ),
        ),
        environment_activation_variable_sets=(("VERTEXAI_PROJECT", "VERTEXAI_LOCATION"),),
        documentation_url="https://cloud.google.com/vertex-ai/docs",
        model_cost_providers=("vertex_ai",),
        openrouter_creator="google",
    ),
    ProviderTypeSpec(
        provider_type=ProviderType.OLLAMA,
        display_name="Ollama",
        model_routing_prefix="ollama_chat",
        capabilities=frozenset({LLM, EMBEDDING}),
        credential_fields=(
            api_base_field("OLLAMA_API_BASE", required=True, placeholder="http://localhost:11434"),
        ),
        environment_activation_variable_sets=(("OLLAMA_API_BASE",),),
        documentation_url="https://github.com/ollama/ollama/blob/main/docs/api.md",
        supports_live_model_listing=True,
        model_cost_providers=("ollama",),
        model_routing_prefix_by_capability={EMBEDDING: "ollama"},
    ),
    ProviderTypeSpec(
        provider_type=ProviderType.OPENAI_COMPATIBLE,
        display_name="OpenAI-compatible",
        model_routing_prefix="openai",
        capabilities=frozenset({LLM, EMBEDDING, RERANK, DECISION}),
        credential_fields=(
            api_base_field(
                "OPENAI_COMPATIBLE_API_BASE", required=True, placeholder="http://localhost:8000/v1"
            ),
            api_key_field("OPENAI_COMPATIBLE_API_KEY", required=False),
            model_ids_field("OPENAI_COMPATIBLE_MODELS"),
            model_ids_field(
                "OPENAI_COMPATIBLE_EMBEDDING_MODELS",
                name="embedding_models",
                label="Embedding model ids",
                placeholder="bge-m3",
            ),
            model_ids_field(
                "OPENAI_COMPATIBLE_RERANK_MODELS",
                name="rerank_models",
                label="Rerank model ids",
                placeholder="bge-reranker-v2-m3",
            ),
            model_prices_field("OPENAI_COMPATIBLE_MODEL_PRICES"),
        ),
        environment_activation_variable_sets=(("OPENAI_COMPATIBLE_API_BASE",),),
        documentation_url="https://docs.litellm.ai/docs/providers/openai_compatible",
        supports_live_model_listing=True,
        user_selectable_capabilities=True,
        model_routing_prefix_by_capability={DECISION: "hosted_vllm", RERANK: "hosted_vllm"},
    ),
    ProviderTypeSpec(
        provider_type=ProviderType.ANTHROPIC_COMPATIBLE,
        display_name="Anthropic-compatible",
        model_routing_prefix="anthropic",
        capabilities=frozenset({LLM}),
        credential_fields=(
            api_base_field("ANTHROPIC_COMPATIBLE_API_BASE", required=True),
            api_key_field("ANTHROPIC_COMPATIBLE_API_KEY"),
            model_ids_field("ANTHROPIC_COMPATIBLE_MODELS"),
            model_prices_field("ANTHROPIC_COMPATIBLE_MODEL_PRICES"),
        ),
        environment_activation_variable_sets=(
            ("ANTHROPIC_COMPATIBLE_API_BASE", "ANTHROPIC_COMPATIBLE_API_KEY"),
        ),
        documentation_url="https://docs.litellm.ai/docs/providers/anthropic",
        user_selectable_capabilities=True,
    ),
    ProviderTypeSpec(
        provider_type=ProviderType.LOCAL,
        display_name="Local",
        model_routing_prefix=None,
        capabilities=frozenset({EMBEDDING, RERANK}),
        credential_fields=(),
        environment_activation_variable_sets=(),
        documentation_url="https://www.sbert.net",
    ),
    ProviderTypeSpec(
        provider_type=ProviderType.DOCLING,
        display_name="Docling",
        model_routing_prefix=None,
        capabilities=frozenset({DOCUMENT_PARSER}),
        credential_fields=(
            api_base_field("DOCLING_SERVE_URL", required=True, placeholder="http://localhost:5001"),
            api_key_field("DOCLING_SERVE_API_KEY", required=False),
        ),
        environment_activation_variable_sets=(("DOCLING_SERVE_URL",),),
        documentation_url="https://github.com/docling-project/docling-serve",
    ),
    ProviderTypeSpec(
        provider_type=ProviderType.LLAMAPARSE,
        display_name="LlamaParse",
        model_routing_prefix=None,
        capabilities=frozenset({DOCUMENT_PARSER}),
        credential_fields=(
            api_key_field("LLAMA_CLOUD_API_KEY"),
            api_base_field(
                "LLAMA_CLOUD_BASE_URL",
                required=False,
                placeholder="https://api.cloud.llamaindex.ai",
            ),
        ),
        environment_activation_variable_sets=(("LLAMA_CLOUD_API_KEY",),),
        documentation_url="https://developers.llamaindex.ai/llamaparse/",
    ),
    ProviderTypeSpec(
        provider_type=ProviderType.AZURE_DOCUMENT_INTELLIGENCE,
        display_name="Azure Document Intelligence",
        model_routing_prefix=None,
        capabilities=frozenset({DOCUMENT_PARSER}),
        credential_fields=(
            api_key_field("AZURE_DOCUMENT_INTELLIGENCE_KEY"),
            api_base_field(
                "AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT",
                required=True,
                placeholder="https://my-resource.cognitiveservices.azure.com",
            ),
        ),
        environment_activation_variable_sets=(
            ("AZURE_DOCUMENT_INTELLIGENCE_KEY", "AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT"),
        ),
        documentation_url="https://learn.microsoft.com/azure/ai-services/document-intelligence/",
    ),
)

PROVIDER_CATALOG: Mapping[ProviderType, ProviderTypeSpec] = MappingProxyType(
    {spec.provider_type: spec for spec in _PROVIDER_SPECS}
)


def provider_type_spec(provider_type: str) -> ProviderTypeSpec:
    try:
        return PROVIDER_CATALOG[ProviderType(provider_type)]
    except ValueError as error:
        raise UnknownConnectionTypeError(connection_type=provider_type) from error

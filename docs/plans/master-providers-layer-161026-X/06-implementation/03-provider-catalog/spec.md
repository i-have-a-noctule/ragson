# Provider Catalog Implementation

## Overview

Two data-driven catalogs:
- `PROVIDER_CATALOG` holds the 22 provider types, each with its capabilities, credential fields, env variables and LiteLLM routing.
- `LOCAL_MODEL_CATALOG` holds the curated local sentence-transformers models.

Adding a provider means adding one entry.

## Files to Modify/Create

- `infrastructure/providers/__init__.py` (new): empty.
- `infrastructure/providers/catalog.py` (new): exports `ProviderType`, `CredentialFieldKind`, `CredentialFieldSpec`, `ProviderTypeSpec` (fields in `03-design.md`), `PROVIDER_CATALOG`, `provider_type_spec(provider_type) -> ProviderTypeSpec` (raises `UnknownProviderTypeError`) and `available_provider_types() -> list[ProviderType]`.
- `infrastructure/providers/local_models.py` (new): exports `LocalModelSpec`, `LOCAL_MODEL_CATALOG: dict[str, LocalModelSpec]` (keyed by `model_id`) and `local_model_spec(model_id) -> LocalModelSpec | None`.
- `infrastructure/providers/errors.py` (new): every infrastructure provider error. The list is in module 04, so it is defined once.

## Implementation Guidelines

### Shared credential-field helpers (orientative)
```python
def api_key_field(environment_variable: str, *, required: bool = True) -> CredentialFieldSpec:
    return CredentialFieldSpec(
        "api_key", "API key", CredentialFieldKind.SECRET, required, environment_variable
    )


def api_base_field(
    environment_variable: str | None, *, required: bool, placeholder: str | None = None
) -> CredentialFieldSpec: ...
```

### Catalog table (implement exactly; C = capabilities)

| provider_type | display_name | litellm_prefix | C | credential fields (env var) | activation vars | live listing | cost provider |
|---|---|---|---|---|---|---|---|
| openrouter | OpenRouter | `openrouter` | llm, embedding, decision | api_key (OPENROUTER_API_KEY) | OPENROUTER_API_KEY | yes | openrouter |
| openai | OpenAI | `openai` | llm, embedding, decision | api_key (OPENAI_API_KEY), api_base opt (OPENAI_BASE_URL) | OPENAI_API_KEY | yes | openai |
| anthropic | Anthropic | `anthropic` | llm | api_key (ANTHROPIC_API_KEY) | ANTHROPIC_API_KEY | yes | anthropic |
| gemini | Google AI Studio | `gemini` | llm, embedding | api_key (GEMINI_API_KEY) | GEMINI_API_KEY | yes | gemini |
| xai | xAI | `xai` | llm | api_key (XAI_API_KEY) | XAI_API_KEY | yes | xai |
| cerebras | Cerebras | `cerebras` | llm | api_key (CEREBRAS_API_KEY) | CEREBRAS_API_KEY | no | cerebras |
| groq | Groq | `groq` | llm | api_key (GROQ_API_KEY) | GROQ_API_KEY | yes | groq |
| mistral | Mistral | `mistral` | llm, embedding | api_key (MISTRAL_API_KEY) | MISTRAL_API_KEY | yes | mistral |
| deepseek | DeepSeek | `deepseek` | llm | api_key (DEEPSEEK_API_KEY) | DEEPSEEK_API_KEY | no | deepseek |
| together_ai | Together AI | `together_ai` | llm, embedding, rerank | api_key (TOGETHERAI_API_KEY) | TOGETHERAI_API_KEY | yes | together_ai |
| fireworks_ai | Fireworks AI | `fireworks_ai` | llm, embedding, rerank | api_key (FIREWORKS_AI_API_KEY) | FIREWORKS_AI_API_KEY | yes | fireworks_ai |
| cohere | Cohere | `cohere` (chat: `cohere_chat`) | llm, embedding, rerank | api_key (COHERE_API_KEY) | COHERE_API_KEY | no | cohere |
| jina_ai | Jina AI | `jina_ai` | embedding, rerank | api_key (JINA_AI_API_KEY) | JINA_AI_API_KEY | no | jina_ai |
| voyage | Voyage AI | `voyage` | embedding, rerank | api_key (VOYAGE_API_KEY) | VOYAGE_API_KEY | no | voyage |
| azure_openai | Azure OpenAI | `azure` | llm, embedding | api_key (AZURE_API_KEY), api_base req (AZURE_API_BASE), api_version req (AZURE_API_VERSION) | AZURE_API_KEY, AZURE_API_BASE, AZURE_API_VERSION | no | azure |
| azure_ai | Azure AI Foundry | `azure_ai` | llm, embedding, rerank, decision | api_key (AZURE_AI_API_KEY), api_base req (AZURE_AI_API_BASE) | AZURE_AI_API_KEY, AZURE_AI_API_BASE | no | azure_ai |
| bedrock | AWS Bedrock | `bedrock` | llm, embedding, rerank | aws_access_key_id (AWS_ACCESS_KEY_ID), aws_secret_access_key secret (AWS_SECRET_ACCESS_KEY), aws_session_token secret opt (AWS_SESSION_TOKEN), aws_region_name req (AWS_REGION_NAME) | AWS_REGION_NAME + (AWS_ACCESS_KEY_ID & AWS_SECRET_ACCESS_KEY, or AWS_PROFILE) | no | bedrock |
| vertex_ai | Google Vertex AI | `vertex_ai` | llm, embedding, rerank | vertex_project req (VERTEXAI_PROJECT), vertex_location req (VERTEXAI_LOCATION), vertex_credentials json_secret req in UI | VERTEXAI_PROJECT, VERTEXAI_LOCATION | no | vertex_ai-language-models (filter by prefix `vertex_ai`) |
| ollama | Ollama | `ollama_chat` (embedding: `ollama`) | llm, embedding | api_base req (OLLAMA_API_BASE, placeholder http://localhost:11434) | OLLAMA_API_BASE | yes | ollama |
| openai_compatible | OpenAI-compatible | `openai` (decision/rerank: `hosted_vllm`) | llm, embedding, rerank, decision — user selectable | api_base req (OPENAI_COMPATIBLE_API_BASE), api_key opt (OPENAI_COMPATIBLE_API_KEY) | OPENAI_COMPATIBLE_API_BASE | yes | None |
| anthropic_compatible | Anthropic-compatible | `anthropic` | llm | api_base req (ANTHROPIC_COMPATIBLE_API_BASE), api_key (ANTHROPIC_COMPATIBLE_API_KEY) | ANTHROPIC_COMPATIBLE_API_BASE, ANTHROPIC_COMPATIBLE_API_KEY | no | None |
| local | Local (sentence-transformers) | None | embedding, rerank | none | (always present as builtin:local) | n/a (LOCAL_MODEL_CATALOG) | None |

Model routing per capability differs for some types, as the parentheses above show. Encode this as an optional field on the spec:
```python
litellm_prefix_by_capability: Mapping[ProviderCapability, str] = field(default_factory=dict)


def litellm_prefix_for(self, capability: ProviderCapability) -> str | None:
    return self.litellm_prefix_by_capability.get(capability, self.litellm_prefix)
```

Bedrock activation has an OR condition. Model it as `environment_activation_variable_sets: tuple[tuple[str, ...], ...]`: the provider activates when every variable in at least one set is present. For example, bedrock has `(("AWS_REGION_NAME","AWS_ACCESS_KEY_ID","AWS_SECRET_ACCESS_KEY"), ("AWS_REGION_NAME","AWS_PROFILE"))`. This matches the field in the design.

`AWS_PROFILE` and `GOOGLE_APPLICATION_CREDENTIALS` are read **only** for env connections. They are never `CredentialFieldSpec`s, so the UI cannot submit them.

### Local model catalog (implement these entries)

| model_id | cap | dims | max tokens | ~MB | languages | license | prompts / flags |
|---|---|---|---|---|---|---|---|
| BAAI/bge-m3 | embedding | 1024 | 8192 | 2270 | multilingual | MIT | — |
| Qwen/Qwen3-Embedding-0.6B | embedding | 1024 | 32768 | 1200 | multilingual | Apache-2.0 | query_prompt_name="query" |
| sentence-transformers/all-MiniLM-L6-v2 | embedding | 384 | 256 | 90 | english | Apache-2.0 | — |
| sentence-transformers/all-mpnet-base-v2 | embedding | 768 | 384 | 420 | english | Apache-2.0 | — |
| BAAI/bge-small-en-v1.5 | embedding | 384 | 512 | 133 | english | MIT | — |
| BAAI/bge-base-en-v1.5 | embedding | 768 | 512 | 438 | english | MIT | — |
| intfloat/multilingual-e5-large | embedding | 1024 | 512 | 2240 | multilingual | MIT | query_prefix="query: ", document_prefix="passage: " |
| intfloat/e5-base-v2 | embedding | 768 | 512 | 438 | english | MIT | query_prefix="query: ", document_prefix="passage: " |
| nomic-ai/nomic-embed-text-v1.5 | embedding | 768 | 8192 | 547 | english | Apache-2.0 | query_prefix="search_query: ", document_prefix="search_document: ", requires_remote_code |
| Alibaba-NLP/gte-multilingual-base | embedding | 768 | 8192 | 611 | multilingual | Apache-2.0 | requires_remote_code |
| mixedbread-ai/mxbai-embed-large-v1 | embedding | 1024 | 512 | 670 | english | Apache-2.0 | query_prefix="Represent this sentence for searching relevant passages: " |
| BAAI/bge-reranker-v2-m3 | rerank | — | 8192 | 2270 | multilingual | Apache-2.0 | — |
| cross-encoder/ms-marco-MiniLM-L-6-v2 | rerank | — | 512 | 91 | english | Apache-2.0 | — |
| mixedbread-ai/mxbai-rerank-base-v1 | rerank | — | 512 | 740 | english | Apache-2.0 | — |

The sizes are approximate and only used as a fallback. The real size comes from HF at inspect time (module 07).

## Dependencies

Module 02 (`ProviderCapability`).

## Integration Notes

- `GET /providers/types` (module 08) serializes `ProviderTypeSpec` to `ProviderTypeView`. Leave out `litellm_prefix*`; it is an internal detail.
- Module 05 uses `litellm_prefix_for(capability)` to build `f"{prefix}/{model}"`. When the user-typed model already starts with `f"{prefix}/"`, do not add the prefix a second time.
- Module 06 uses `capabilities` and `user_selectable_capabilities` to validate `enabled_capabilities`.

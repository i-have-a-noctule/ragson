from ragson_server.application.providers.role_schemas import ProviderRole
from ragson_server.application.providers.schemas import RoleSettings
from ragson_server.config import Settings


def role_settings(settings: Settings, role: ProviderRole) -> RoleSettings:
    connection_id, model = {
        ProviderRole.LLM: (settings.chat_connection_id, settings.chat_model),
        ProviderRole.JUDGE_LLM: (settings.judge_connection_id, settings.judge_model),
        ProviderRole.ENRICHMENT_LLM: (
            settings.enrichment_connection_id,
            settings.enrichment_model,
        ),
        ProviderRole.CHUNK_CONTEXT_LLM: (
            settings.chunk_context_connection_id,
            settings.chunk_context_model,
        ),
        ProviderRole.EMBEDDING: (settings.embedding_connection_id, settings.embedding_model),
        ProviderRole.DECISION: (settings.decision_connection_id, settings.decision_model),
        ProviderRole.RERANK: (settings.rerank_connection_id, settings.rerank_model),
    }[role]
    return RoleSettings(connection_id=connection_id, model=model)

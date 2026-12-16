from typing import assert_never

from ragson_server.application.providers.role_schemas import ProviderRole
from ragson_server.application.providers.schemas import RoleSettings
from ragson_server.config import Settings


def role_settings(settings: Settings, role: ProviderRole) -> RoleSettings:
    match role:
        case ProviderRole.LLM:
            return RoleSettings(
                connection_id=settings.chat_connection_id, model=settings.chat_model
            )
        case ProviderRole.JUDGE_LLM:
            return RoleSettings(
                connection_id=settings.judge_connection_id, model=settings.judge_model
            )
        case ProviderRole.ENRICHMENT_LLM:
            return RoleSettings(
                connection_id=settings.enrichment_connection_id, model=settings.enrichment_model
            )
        case ProviderRole.CHUNK_CONTEXT_LLM:
            return RoleSettings(
                connection_id=settings.chunk_context_connection_id,
                model=settings.chunk_context_model,
            )
        case ProviderRole.ENTITY_EXTRACTION_LLM:
            return RoleSettings(
                connection_id=settings.entity_extraction_connection_id,
                model=settings.entity_extraction_model,
            )
        case ProviderRole.VISION_LLM:
            return RoleSettings(
                connection_id=settings.vision_connection_id, model=settings.vision_model
            )
        case ProviderRole.EMBEDDING:
            return RoleSettings(
                connection_id=settings.embedding_connection_id, model=settings.embedding_model
            )
        case ProviderRole.DECISION:
            return RoleSettings(
                connection_id=settings.decision_connection_id, model=settings.decision_model
            )
        case ProviderRole.ROUTING_DECISION:
            return RoleSettings(
                connection_id=settings.routing_decision_connection_id,
                model=settings.routing_decision_model,
            )
        case ProviderRole.RERANK_DECISION:
            return RoleSettings(
                connection_id=settings.rerank_decision_connection_id,
                model=settings.rerank_decision_model,
            )
        case ProviderRole.RERANK:
            return RoleSettings(
                connection_id=settings.rerank_connection_id, model=settings.rerank_model
            )
        case _:
            assert_never(role)

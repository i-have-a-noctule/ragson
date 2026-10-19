from collections.abc import Sequence

from rag_sdk.core.schemas import JsonObject
from rag_sdk.strategies.catalog import parameters_for
from rag_sdk.strategies.schemas import ProviderProvenance, RAGQuery, RAGResult
from rag_sdk.tracing.schemas import ExecutionScope
from rag_server.application.providers.role_schemas import ProviderRole


def _role_provenance(
    providers_used: Sequence[ProviderProvenance], role: ProviderRole
) -> ProviderProvenance | None:
    return next(
        (provenance for provenance in providers_used if provenance.role == role.value), None
    )


def query_tags(
    query: RAGQuery, providers_used: Sequence[ProviderProvenance], scope: ExecutionScope
) -> tuple[str, ...]:
    llm = _role_provenance(providers_used, ProviderRole.LLM)
    embedding = _role_provenance(providers_used, ProviderRole.EMBEDDING)
    provider_tags = [
        *([f"llm_provider:{llm.provider_type}"] if llm else []),
        *([f"embedding_provider:{embedding.provider_type}", embedding.model] if embedding else []),
    ]
    return (query.strategy, *provider_tags, query.index_id, scope.mode)


def query_metadata(
    query: RAGQuery, providers_used: Sequence[ProviderProvenance], chat_model: str
) -> JsonObject:
    embedding = _role_provenance(providers_used, ProviderRole.EMBEDDING)
    return {
        "knowledge_base_ids": list(query.knowledge_base_ids),
        "parameters": parameters_for(query.parameters, query.strategy).model_dump(mode="json"),
        "chat_model": chat_model,
        "index_id": query.index_id,
        "embedding_model": embedding.model if embedding else None,
        "providers": [provenance.model_dump(mode="json") for provenance in providers_used],
    }


def result_metadata(result: RAGResult) -> JsonObject:
    return {
        "strategy": result.strategy,
        "model": result.model,
        "token_usage": result.token_usage.model_dump(mode="json"),
        "latency_ms": result.latency_ms,
        "latency_breakdown_ms": dict(result.latency_breakdown.items()),
        "chunk_count": len(result.chunks),
        "chunk_titles": [chunk.concept.title or chunk.concept_path for chunk in result.chunks],
    }

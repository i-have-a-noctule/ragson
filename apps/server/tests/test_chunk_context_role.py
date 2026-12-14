from ragson_server.application.providers.role_schemas import ProviderRole, ProviderSelection
from ragson_server.application.providers.schemas import RoleDefault
from tests.test_enrichment_role_resolution import (
    CONNECTION_ID,
    LLM_MODEL,
    LanguageModelOnlyConnections,
    resolver,
)

OWN_MODEL = "gpt-5-nano"


async def test_the_chunk_context_role_falls_back_to_the_llm(tmp_path):
    resolved = await resolver(tmp_path).resolve_chunk_context_llm()

    assert resolved.model == LLM_MODEL
    assert resolved.via_fallback


async def test_the_chunk_context_role_uses_its_own_default(tmp_path, monkeypatch):
    llm_only_default = LanguageModelOnlyConnections.default_selection

    async def default_selection(
        connections: LanguageModelOnlyConnections, role: ProviderRole
    ) -> RoleDefault:
        if role is not ProviderRole.CHUNK_CONTEXT_LLM:
            return await llm_only_default(connections, role)
        return RoleDefault(
            selection=ProviderSelection(connection_id=CONNECTION_ID, model=OWN_MODEL),
            source="user",
        )

    monkeypatch.setattr(LanguageModelOnlyConnections, "default_selection", default_selection)

    resolved = await resolver(tmp_path).resolve_chunk_context_llm()

    assert resolved.model == OWN_MODEL
    assert not resolved.via_fallback

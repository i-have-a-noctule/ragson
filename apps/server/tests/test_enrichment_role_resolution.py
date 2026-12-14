from types import SimpleNamespace

from ragson_server.application.jobs.contenders import merged_selections
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.application.providers.role_schemas import (
    ProviderRole,
    ProviderSelection,
    ProviderSelections,
)
from ragson_server.application.providers.schemas import ResolvedRoleKey, RoleDefault
from tests.conftest import build_harness

CONNECTION_ID = "openai"
LLM_MODEL = "gpt-5"
ENRICHMENT_SELECTION = ProviderSelection(connection_id=CONNECTION_ID, model="gpt-5-mini")
ROLES_WITH_A_USER_DEFAULT = {
    ProviderRole.LLM: LLM_MODEL,
    ProviderRole.EMBEDDING: "text-embedding-3-small",
}


class LanguageModelOnlyConnections:
    async def default_selection(self, role: ProviderRole) -> RoleDefault:
        model = ROLES_WITH_A_USER_DEFAULT.get(role)
        if model is None:
            return RoleDefault(selection=None, source="none")
        return RoleDefault(
            selection=ProviderSelection(connection_id=CONNECTION_ID, model=model), source="user"
        )

    async def validate_selection(
        self, role: ProviderRole, selection: ProviderSelection
    ) -> ResolvedRoleKey:
        return ResolvedRoleKey(
            connection_id=selection.connection_id, revision=1, model=selection.model
        )

    async def verify_selection(self, role: ProviderRole, selection: ProviderSelection) -> None:
        return None

    async def get_connection(self, connection_id: str) -> SimpleNamespace:
        return SimpleNamespace(provider_type=SimpleNamespace(value="openai"))


def resolver(tmp_path) -> ProviderSelectionResolver:
    return ProviderSelectionResolver(
        connections=LanguageModelOnlyConnections(),  # pyright: ignore[reportArgumentType]
        settings=build_harness(tmp_path / "kbs").settings,
    )


async def test_enrichment_without_its_own_model_falls_back_to_the_llm(tmp_path):
    resolved = await resolver(tmp_path).resolve(ProviderSelections())

    assert resolved.key.enrichment_llm.model == LLM_MODEL
    assert resolved.key.enrichment_llm.via_fallback


async def test_enrichment_uses_the_model_it_was_given(tmp_path):
    resolved = await resolver(tmp_path).resolve(
        ProviderSelections(enrichment_llm=ENRICHMENT_SELECTION)
    )

    assert resolved.key.enrichment_llm.model == ENRICHMENT_SELECTION.model
    assert not resolved.key.enrichment_llm.via_fallback


def test_a_contender_enrichment_model_wins_over_the_shared_one():
    shared = ProviderSelections(
        enrichment_llm=ProviderSelection(connection_id=CONNECTION_ID, model="shared")
    )

    merged = merged_selections(shared, ProviderSelections(enrichment_llm=ENRICHMENT_SELECTION))

    assert merged.enrichment_llm == ENRICHMENT_SELECTION


async def test_without_a_decision_default_routing_has_no_model(tmp_path):
    assert not await resolver(tmp_path).has_default_decision_model()

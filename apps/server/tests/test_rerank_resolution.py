from types import SimpleNamespace

import pytest

from ragson_server.application.providers.errors import CapabilityNotEnabledError
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.application.providers.role_schemas import (
    ProviderRole,
    ProviderSelection,
    ProviderSelections,
)
from ragson_server.application.providers.schemas import ResolvedRoleKey, RoleDefault
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability
from tests.conftest import build_harness

LLM_ONLY_CONNECTION_ID = "openai"
STALE_RERANK_DEFAULT = ProviderSelection(connection_id=LLM_ONLY_CONNECTION_ID, model="gpt-5")


class StaleRerankDefaultConnections:
    async def default_selection(self, role: ProviderRole) -> RoleDefault:
        model = "gpt-5" if role is not ProviderRole.EMBEDDING else "text-embedding-3-small"
        return RoleDefault(
            selection=ProviderSelection(connection_id=LLM_ONLY_CONNECTION_ID, model=model),
            source="user",
        )

    async def validate_selection(
        self, role: ProviderRole, selection: ProviderSelection
    ) -> ResolvedRoleKey:
        if role is ProviderRole.RERANK:
            raise CapabilityNotEnabledError(
                connection_id=selection.connection_id, capability=ProviderCapability.RERANK
            )
        return ResolvedRoleKey(
            connection_id=selection.connection_id, revision=1, model=selection.model
        )

    async def verify_selection(self, role: ProviderRole, selection: ProviderSelection) -> None:
        return None

    async def get_connection(self, connection_id: str) -> SimpleNamespace:
        return SimpleNamespace(provider_type=SimpleNamespace(value="openai"))


def resolver(tmp_path) -> ProviderSelectionResolver:
    return ProviderSelectionResolver(
        connections=StaleRerankDefaultConnections(),  # pyright: ignore[reportArgumentType]
        settings=build_harness(tmp_path / "kbs").settings,
    )


async def test_a_stale_rerank_default_leaves_the_run_without_a_reranker(tmp_path):
    resolved = await resolver(tmp_path).resolve(ProviderSelections())

    assert resolved.key.rerank is None
    assert resolved.key.llm.model == "gpt-5"


async def test_an_explicit_rerank_choice_on_a_connection_without_rerank_is_refused(tmp_path):
    with pytest.raises(CapabilityNotEnabledError):
        await resolver(tmp_path).resolve(ProviderSelections(rerank=STALE_RERANK_DEFAULT))

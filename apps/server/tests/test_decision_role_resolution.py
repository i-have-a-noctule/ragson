import pytest
from pydantic import ValidationError

from ragson_server.application.jobs.contenders import merged_selections
from ragson_server.application.jobs.schemas import ContenderRequest
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.application.providers.role_schemas import (
    ProviderRole,
    ProviderSelection,
    ProviderSelections,
)
from ragson_server.application.providers.schemas import ResolvedRoleKey, RoleDefault
from ragson_server.infrastructure.connections.errors import UnknownConnectionError
from ragson_server.infrastructure.connections.schemas import ConnectionDomain
from tests.conftest import build_harness
from tests.test_enrichment_role_resolution import (
    CONNECTION_ID,
    LanguageModelOnlyConnections,
    resolver,
)

DECISION_SELECTION = ProviderSelection(connection_id=CONNECTION_ID, model="jev")
ROUTING_SELECTION = ProviderSelection(connection_id=CONNECTION_ID, model="jev-mini")


async def test_the_stage_decision_roles_fall_back_to_the_decision_model(tmp_path):
    resolved = await resolver(tmp_path).resolve(ProviderSelections(decision=DECISION_SELECTION))

    for stage_key in (resolved.key.routing_decision, resolved.key.rerank_decision):
        assert stage_key is not None
        assert stage_key.model == DECISION_SELECTION.model
        assert stage_key.via_fallback
    assert {provenance.role for provenance in resolved.provenance} >= {
        "routing_decision",
        "rerank_decision",
    }


async def test_a_stage_decision_role_runs_on_its_own_model(tmp_path):
    resolved = await resolver(tmp_path).resolve(
        ProviderSelections(decision=DECISION_SELECTION, routing_decision=ROUTING_SELECTION)
    )

    assert resolved.key.routing_decision is not None
    assert resolved.key.routing_decision.model == ROUTING_SELECTION.model
    assert not resolved.key.routing_decision.via_fallback
    assert resolved.key.decision is not None
    assert resolved.key.decision.model == DECISION_SELECTION.model


async def test_without_a_decision_model_the_stage_roles_have_none(tmp_path):
    resolved = await resolver(tmp_path).resolve(ProviderSelections())

    assert resolved.key.routing_decision is None
    assert resolved.key.rerank_decision is None


def test_a_contender_picks_its_stage_models_and_keeps_the_shared_judge():
    shared = ProviderSelections(decision=DECISION_SELECTION)
    overrides = ProviderSelections(rerank_decision=ROUTING_SELECTION)

    merged = merged_selections(shared, overrides)
    accepted = ContenderRequest(
        contender_id="cheap-rerank", strategy="hybrid_bm25_rerank", providers=overrides
    )

    assert merged.decision == DECISION_SELECTION
    assert merged.rerank_decision == ROUTING_SELECTION
    assert accepted.providers.rerank_decision == ROUTING_SELECTION
    with pytest.raises(ValidationError, match="correctness judge"):
        ContenderRequest(
            contender_id="own-judge",
            strategy="simple",
            providers=ProviderSelections(decision=DECISION_SELECTION),
        )


class BrokenRoutingDefaultConnections(LanguageModelOnlyConnections):
    async def default_selection(self, role: ProviderRole) -> RoleDefault:
        if role is ProviderRole.ROUTING_DECISION:
            return RoleDefault(
                selection=ProviderSelection(connection_id="removed", model="jev-mini"),
                source="user",
            )
        return await super().default_selection(role)

    async def validate_selection(
        self, role: ProviderRole, selection: ProviderSelection
    ) -> ResolvedRoleKey:
        if selection.connection_id == "removed":
            raise UnknownConnectionError(connection_id="removed", domain=ConnectionDomain.PROVIDER)
        return await super().validate_selection(role, selection)


async def test_a_broken_stage_default_falls_back_to_the_decision_model(tmp_path):
    resolver = ProviderSelectionResolver(
        connections=BrokenRoutingDefaultConnections(),  # pyright: ignore[reportArgumentType]
        settings=build_harness(tmp_path / "kbs").settings,
    )

    resolved = await resolver.resolve(ProviderSelections(decision=DECISION_SELECTION))

    assert resolved.key.routing_decision is not None
    assert resolved.key.routing_decision.model == DECISION_SELECTION.model

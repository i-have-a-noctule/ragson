from ragson_server.application.providers.role_schemas import (
    ProviderSelection,
    ProviderSelections,
)
from tests.test_enrichment_role_resolution import CONNECTION_ID, resolver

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

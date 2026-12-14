import pytest

from ragson_sdk.integrations.litellm.temperature_support import accepts_temperature
from ragson_sdk.strategies.schemas import (
    DEFAULT_ANSWER_TEMPERATURE,
    DEFAULT_ENRICHMENT_TEMPERATURE,
    StrategyParameterSet,
)
from ragson_server.application.providers.schemas import DefaultTemperatures
from ragson_server.application.strategies.temperatures import with_default_temperatures
from tests.test_api_e2e import (
    contender,
    demo_experiment_request,
    make_experiment_client,
    wait_for_experiment,
)

SAVED_TEMPERATURES = {
    "answer_temperature": 0.2,
    "agent_turn_temperature": 0.05,
    "enrichment_temperature": 0.6,
    "judge_temperature": 0.0,
}


def test_saved_default_temperatures_come_back(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        initial = client.get("/providers/default-temperatures").json()
        client.put("/providers/default-temperatures", json=SAVED_TEMPERATURES)
        saved = client.get("/providers/default-temperatures").json()

    assert initial["answer_temperature"] == DEFAULT_ANSWER_TEMPERATURE
    assert initial["enrichment_temperature"] == DEFAULT_ENRICHMENT_TEMPERATURE
    assert saved == SAVED_TEMPERATURES


def test_a_temperature_out_of_bounds_is_refused(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        response = client.put(
            "/providers/default-temperatures",
            json={**SAVED_TEMPERATURES, "answer_temperature": 2.5},
        )

    assert response.status_code == 422


def test_the_parameter_catalog_starts_new_contenders_at_the_saved_defaults(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        client.put("/providers/default-temperatures", json=SAVED_TEMPERATURES)
        catalog = client.get("/rag/strategies/parameters").json()

    defaults_by_strategy = {
        entry["strategy"]: {spec["name"]: spec["default"] for spec in entry["parameters"]}
        for entry in catalog
    }
    assert defaults_by_strategy["simple"]["answer_temperature"] == 0.2
    assert defaults_by_strategy["agentic"]["agent_turn_temperature"] == 0.05
    assert defaults_by_strategy["evidence_judge"]["judge_temperature"] == 0.0
    assert defaults_by_strategy["knowledge_graph"]["enrichment_temperature"] == 0.6


def test_only_unset_temperatures_take_the_saved_default():
    requested = StrategyParameterSet.model_validate({"simple": {"answer_temperature": 0}})

    filled = with_default_temperatures(
        requested, DefaultTemperatures.model_validate(SAVED_TEMPERATURES)
    )

    simple = filled.parameters_of("simple").model_dump()
    assert simple["answer_temperature"] == 0
    assert simple["enrichment_temperature"] == 0.6
    assert filled.parameters_of("agentic").model_dump()["agent_turn_temperature"] == 0.05


def test_a_contender_records_the_temperatures_it_ran_with(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        client.put("/providers/default-temperatures", json=SAVED_TEMPERATURES)
        client.post("/knowledge-bases/demo_kb/ingest")
        experiment_id = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[contender("simple", parameters={"simple": {"answer_temperature": 0}})]
            ),
        ).json()["experiment_id"]
        experiment = wait_for_experiment(client, experiment_id)

    recorded = experiment["contenders"][0]
    assert recorded["temperatures"] == {"answer_temperature": 0, "enrichment_temperature": 0.6}
    assert recorded["parameters"]["simple"]["answer_temperature"] == 0


@pytest.mark.parametrize(
    ("routed_model", "accepts"),
    [
        ("openai/o3", False),
        ("anthropic/claude-opus-5-5", False),
        ("openai/gpt-4.1", True),
        ("openrouter/anthropic/claude-opus-5-5", True),
        ("anthropic/glm-5.3-flash", True),
    ],
)
def test_reasoning_models_that_refuse_a_temperature_are_detected(routed_model: str, accepts: bool):
    assert accepts_temperature(routed_model) is accepts

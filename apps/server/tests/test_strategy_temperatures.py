import pytest

from ragson_sdk.language_models.schemas import CompletionRequest
from ragson_sdk.query_enrichment.schemas import QueryEnrichmentConfig, RewritingSettings
from ragson_sdk.strategies.schemas import RAGQuery, StrategyName, StrategyParameterSet
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, TestHarness, build_ingested_harness

ANSWER_TEMPERATURE = 0.15
AGENT_TURN_TEMPERATURE = 0.25
ENRICHMENT_TEMPERATURE = 0.45
JUDGE_TEMPERATURE = 0.05


@pytest.fixture
def ingested_harness(tmp_path) -> TestHarness:
    harness, _pipeline = build_ingested_harness(tmp_path)
    return harness


def query_with_temperatures(strategy: StrategyName, temperatures: dict[str, float]) -> RAGQuery:
    return RAGQuery(
        query="How does hybrid search work?",
        strategy=strategy,
        knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,),
        query_enrichment=QueryEnrichmentConfig(rewriting=RewritingSettings()),
        parameters=StrategyParameterSet.model_validate({strategy: temperatures}),
    )


def temperatures_by_prompt(
    requests: list[CompletionRequest],
) -> dict[str | None, set[float | None]]:
    temperatures: dict[str | None, set[float | None]] = {}
    for request in requests:
        temperatures.setdefault(request.prompt_name, set()).add(request.temperature)
    return temperatures


async def test_each_step_of_the_evidence_judge_sends_its_own_temperature(
    ingested_harness: TestHarness,
):
    await ingested_harness.execute(
        query_with_temperatures(
            "evidence_judge",
            {
                "answer_temperature": ANSWER_TEMPERATURE,
                "enrichment_temperature": ENRICHMENT_TEMPERATURE,
                "judge_temperature": JUDGE_TEMPERATURE,
            },
        )
    )

    language_model_temperatures = temperatures_by_prompt(ingested_harness.language_model.requests)
    judge_temperatures = temperatures_by_prompt(ingested_harness.judge_language_model.requests)
    assert language_model_temperatures == {
        "enrich.rewrite": {ENRICHMENT_TEMPERATURE},
        "answer.generate": {ANSWER_TEMPERATURE},
    }
    assert set().union(*judge_temperatures.values()) == {JUDGE_TEMPERATURE}


async def test_agent_turns_send_their_own_temperature(
    ingested_harness: TestHarness,
):
    await ingested_harness.execute(
        query_with_temperatures(
            "agentic",
            {
                "agent_turn_temperature": AGENT_TURN_TEMPERATURE,
                "enrichment_temperature": ENRICHMENT_TEMPERATURE,
            },
        )
    )

    temperatures = temperatures_by_prompt(ingested_harness.language_model.requests)
    assert temperatures.pop("enrich.rewrite") == {ENRICHMENT_TEMPERATURE}
    assert set().union(*temperatures.values()) == {AGENT_TURN_TEMPERATURE}

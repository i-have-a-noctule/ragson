import pytest

from ragson_sdk.ingestion.schemas import IngestionRequest
from ragson_sdk.strategies.schemas import RAGQuery, RAGResult, StrategyParameterSet
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, TestHarness, build_harness, write_demo_bundle

TOP_K = 2
COPY_COUNT = 6
POLICY = "Employees get 26 vacation days per year."
# The settings that leave a different passage in the pool of each architecture.
POOL_PARAMETERS: dict[str, dict[str, object]] = {
    "simple": {},
    "hybrid_bm25": {},
    "hybrid_bm25_rerank": {},
    "evidence_judge": {"drop_irrelevant_passages": False},
    "knowledge_graph": {"seed_chunk_count": 20},
}


@pytest.fixture
async def harness(tmp_path) -> TestHarness:
    bundle = tmp_path / DEMO_KNOWLEDGE_BASE_ID
    write_demo_bundle(bundle)
    for number in range(COPY_COUNT):
        (bundle / f"concepts/vacation-{number}.md").write_text(
            f"---\ntype: concept\ntitle: Vacation\n---\n\n{POLICY}\n", encoding="utf-8"
        )
    demo_harness = build_harness(tmp_path)
    await demo_harness.pipeline().ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID))
    return demo_harness


async def ask(harness: TestHarness, strategy: str, diversity: float) -> RAGResult:
    parameters = {
        "top_k": TOP_K,
        "passage_diversity": diversity,
        **POOL_PARAMETERS[strategy],
    }
    return await harness.execute(
        RAGQuery(
            query="How many vacation days do employees get?",
            strategy=strategy,
            knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,),
            parameters=StrategyParameterSet.model_validate({strategy: parameters}),
        )
    )


@pytest.mark.parametrize("strategy", POOL_PARAMETERS)
async def test_every_ranking_architecture_moves_copies_under_the_cut(harness, strategy):
    plain = await ask(harness, strategy, 0.0)
    diverse = await ask(harness, strategy, 0.9)

    assert [chunk.text for chunk in plain.chunks] == [POLICY] * TOP_K
    assert len({chunk.text for chunk in diverse.chunks}) == TOP_K
    stage = next(stage for stage in diverse.audit if stage.step == "select.diversity")
    assert stage.kind == "select"
    assert len(stage.passages) > TOP_K
    assert [passage.rank for passage in stage.passages if passage.kept] == [1, 2]
    assert all(passage.previous_rank for passage in stage.passages)
    assert {drop.reason for drop in stage.dropped} == {"cut_by_top_k"}
    assert {"vector_fetch", "passage_diversity"} <= set(diverse.latency_breakdown)
    assert not {"vector_fetch", "passage_diversity"} & set(plain.latency_breakdown)


async def test_the_pool_grows_only_with_the_setting(harness):
    assert retrieved_count(await ask(harness, "simple", 0.0)) == TOP_K
    assert retrieved_count(await ask(harness, "simple", 0.3)) == TOP_K * 4


async def test_a_minimum_score_cuts_the_same_wider_pool(harness):
    result = await harness.execute(
        RAGQuery(
            query="How many vacation days do employees get?",
            strategy="simple",
            knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,),
            parameters=StrategyParameterSet.model_validate(
                {"simple": {"top_k": TOP_K, "minimum_passage_score": 0.01}}
            ),
        )
    )

    assert retrieved_count(result) == TOP_K * 4


def retrieved_count(result: RAGResult) -> int:
    return next(len(stage.passages) for stage in result.audit if stage.kind == "retrieve")

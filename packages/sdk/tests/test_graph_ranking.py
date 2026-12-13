from ragson_sdk.chunks.building import retrieved
from ragson_sdk.chunks.schemas import Chunk, ChunkSignals, ConceptAttributes, RetrievedChunk
from ragson_sdk.core.ranking import ranked_by_relevance
from ragson_sdk.graph_stores.schemas import GraphNode
from ragson_sdk.retrieval.retrievers.graph import graph_ranking, nearest_concepts

KNOWLEDGE_BASE_ID = "policies"


def passage(chunk_id: str, concept_path: str, score: float, hops: int | None) -> RetrievedChunk:
    chunk = Chunk(
        chunk_id=chunk_id,
        knowledge_base_id=KNOWLEDGE_BASE_ID,
        concept_path=concept_path,
        ordinal=0,
        text=f"text of {chunk_id}",
        content_hash=chunk_id,
        concept=ConceptAttributes(),
    )
    return retrieved(chunk, score=score, signals=ChunkSignals(graph_hops=hops))


def test_seeds_rank_by_relevance_then_neighbors_by_hops_score_and_path():
    seeds = [passage("seed-b", "b.md", 0.7, 0), passage("seed-a", "a.md", 0.9, 0)]
    neighbors = [
        passage("far", "far.md", 0.4, 2),
        passage("near-z", "z.md", 0.3, 1),
        passage("near-y", "y.md", 0.3, 1),
        passage("near-strong", "w.md", 0.45, 1),
    ]

    ranking = graph_ranking(seeds, neighbors, top_k=10)

    assert [chunk.chunk_id for chunk in ranking] == [
        "seed-a",
        "seed-b",
        "near-strong",
        "near-y",
        "near-z",
        "far",
    ]


def test_one_place_of_the_cut_goes_to_the_best_neighbor_when_seeds_fill_it():
    seeds = [passage(f"seed-{index}", f"s{index}.md", 0.9 - index / 10, 0) for index in range(5)]
    neighbors = [passage("neighbor", "n.md", 0.2, 1)]

    ranking = graph_ranking(seeds, neighbors, top_k=5)

    assert [chunk.chunk_id for chunk in ranking[:5]] == [
        "seed-0",
        "seed-1",
        "seed-2",
        "seed-3",
        "neighbor",
    ]
    assert ranking[5].chunk_id == "seed-4"


def test_the_order_survives_the_sort_by_score_and_stays_in_the_unit_interval():
    seeds = [passage(f"seed-{index}", f"s{index}.md", 0.8, 0) for index in range(3)]
    neighbors = [
        passage("neighbor-b", "b.md", 0.4, 1),
        passage("neighbor-a", "a.md", 0.4, 1),
        passage("lost", "lost.md", 0.0, None),
    ]

    ranking = graph_ranking(seeds, neighbors, top_k=2)

    assert ranked_by_relevance(ranking) == ranking
    assert all(0.0 <= chunk.score <= 1.0 for chunk in ranking)
    assert ranking[0].score == 0.8
    assert ranking[1].chunk_id == "neighbor-a"
    assert ranking[1].score == 0.4
    assert ranking[-1].chunk_id == "lost"


def test_no_neighbor_keeps_the_seed_order_and_scores():
    seeds = [passage("seed-a", "a.md", 0.9, 0), passage("seed-b", "b.md", 0.6, 0)]

    ranking = graph_ranking(seeds, [], top_k=1)

    assert ranking == tuple(seeds)


def test_nearest_concepts_keeps_the_closest_hops_then_the_first_paths():
    nodes = [
        GraphNode(path="c.md", hops=2),
        GraphNode(path="b.md", hops=1),
        GraphNode(path="seed.md", hops=0),
        GraphNode(path="a.md", hops=1),
    ]

    assert [node.path for node in nearest_concepts(nodes, maximum=3)] == [
        "seed.md",
        "a.md",
        "b.md",
    ]

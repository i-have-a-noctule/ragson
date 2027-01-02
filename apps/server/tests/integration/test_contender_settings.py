"""One setting changes, and the result of the contender changes with it.

Catches:
- a setting that Ragson saves and shows but never uses, so two equal pipelines get a false winner
- a default of the Models screen that no contender takes
- a limit of a provider connection that an experiment ignores
- a comparison of two experiments that shows a loss as a gain
- an index build that ignores its own limit of embedding requests, or takes the one of the answers
"""

import json
from collections.abc import Callable, Iterator, Mapping, Sequence
from typing import Any
from uuid import uuid4

import pytest

from ragson_testkit.server import JsonObject, RunningServer
from ragson_testkit.wiremock import Lane

FILES = {
    "refunds.md": "A refund takes five days.",
    "returns.md": "A refund needs the receipt.",
    "shipping.md": "The shipping cost is flat.",
}
REFUND_FILES = ["refunds.md.md", "returns.md.md"]
QUESTION: JsonObject = {
    "question": "How long does a refund take?",
    "expected_answer": "Five days.",
    "expected_source_paths": ["refunds.md.md"],
}


@pytest.fixture(scope="module")
def knowledge_base_id(running_server: RunningServer) -> str:
    knowledge_base_id = f"settings_{uuid4().hex[:8]}"
    running_server.publish_documents(knowledge_base_id, FILES)
    running_server.build_index(knowledge_base_id)
    return knowledge_base_id


@pytest.fixture(scope="module")
def testset_id(running_server: RunningServer, knowledge_base_id: str) -> str:
    return running_server.create_testset(knowledge_base_id, [QUESTION])


class Comparison:
    """One experiment whose second contender changes one setting of the first one."""

    def __init__(self, experiment: dict[str, Any], lane: Lane, models: Mapping[str, str]) -> None:
        self._experiment = experiment
        self._lane = lane
        self._models = models

    def passages(self, contender_id: str) -> list[dict[str, Any]]:
        [run] = [
            run
            for run in self._experiment["cases"][0]["runs"]
            if run["contender_id"] == contender_id
        ]
        assert run["status"] == "done", run["error"]
        return run["result"]["chunks"]

    def sources(self, contender_id: str) -> list[str]:
        return sorted(passage["concept_path"] for passage in self.passages(contender_id))

    def scores(self, contender_id: str) -> list[float]:
        return [passage["score"] for passage in self.passages(contender_id)]

    def answer_request(self, contender_id: str) -> dict[str, Any]:
        """The first request to the answer model, whose name only this contender has."""
        return next(
            body
            for request in self._lane.requests_to("chat/completions")
            if (body := json.loads(request.body))["model"] == self._models[contender_id]
        )


@pytest.fixture
def compare(
    running_server: RunningServer,
    running_lane: Lane,
    unique_name: Callable[[str], str],
    knowledge_base_id: str,
    testset_id: str,
) -> Callable[..., Comparison]:
    def run(changed: JsonObject, *, shared: JsonObject | None = None) -> Comparison:
        models = {"plain": unique_name("careful"), "changed": unique_name("careful")}
        experiment = running_server.run_experiment(
            knowledge_base=knowledge_base_id,
            testset=testset_id,
            contenders=models,
            contender_options={"plain": shared or {}, "changed": {**(shared or {}), **changed}},
        )
        return Comparison(experiment, running_lane, models)

    return run


def simple(**parameters: Any) -> JsonObject:
    return {"parameters": {"simple": parameters}}


def test_passages_per_answer_sets_how_many_passages_the_model_reads(
    compare: Callable[..., Comparison],
):
    comparison = compare(simple(top_k=1))

    assert len(comparison.passages("plain")) == 3
    assert len(comparison.passages("changed")) == 1


def test_a_minimum_score_drops_the_passages_of_another_topic(compare: Callable[..., Comparison]):
    comparison = compare(simple(minimum_passage_score=0.5))

    assert comparison.sources("plain") == [*REFUND_FILES, "shipping.md.md"]
    assert comparison.sources("changed") == REFUND_FILES


def test_diversity_replaces_a_repeated_passage_with_another_topic(
    compare: Callable[..., Comparison],
):
    comparison = compare(simple(top_k=2, passage_diversity=1), shared=simple(top_k=2))

    assert comparison.sources("plain") == REFUND_FILES
    refund_file, other_file = comparison.sources("changed")
    assert refund_file in REFUND_FILES
    assert other_file == "shipping.md.md"


def test_a_rewritten_question_is_the_one_that_the_search_reads(compare: Callable[..., Comparison]):
    comparison = compare({"query_enrichment": {"rewriting": {}}})

    assert comparison.passages("plain")[0]["concept_path"] in REFUND_FILES
    assert comparison.passages("changed")[0]["concept_path"] == "shipping.md.md"


def test_the_search_tool_lets_the_model_choose_its_search(compare: Callable[..., Comparison]):
    comparison = compare(simple(context_delivery="search_tool"))

    assert "tools" not in comparison.answer_request("plain")
    [tool] = comparison.answer_request("changed")["tools"]
    assert tool["function"]["name"] == "search"


def test_an_answer_approach_reaches_the_answer_model(compare: Callable[..., Comparison]):
    comparison = compare({"answer_approach": {"source": "built_in", "approach_id": "quote_first"}})

    instruction = "Copy each one word for word"
    assert instruction not in str(comparison.answer_request("plain")["messages"])
    assert instruction in str(comparison.answer_request("changed")["messages"])


@pytest.fixture
def default_answer_temperature(running_server: RunningServer) -> Iterator[float]:
    path = "/providers/default-temperatures"
    before = running_server.client.get(path).json()
    running_server.client.put(path, json={**before, "answer_temperature": 0.7}).raise_for_status()
    yield 0.7
    running_server.client.put(path, json=before).raise_for_status()


def test_a_contender_takes_the_default_temperature_unless_it_sets_its_own(
    compare: Callable[..., Comparison], default_answer_temperature: float
):
    comparison = compare(simple(answer_temperature=0.2))

    assert comparison.answer_request("plain")["temperature"] == default_answer_temperature
    assert comparison.answer_request("changed")["temperature"] == 0.2


def test_a_context_that_a_model_wrote_is_searched_with_its_chunk(
    running_server: RunningServer, unique_name: Callable[[str], str]
):
    knowledge_base_id = unique_name("context")
    running_server.publish_documents(
        knowledge_base_id,
        {"policy.md": "# First\n\nIt takes five days.\n\n# Second\n\nIt costs four euros."},
    )
    sections = {"chunker": "markdown_headings", "min_section_characters": 0}
    plain = running_server.build_index(knowledge_base_id, chunking=sections)
    contextual = running_server.build_index(
        knowledge_base_id, chunking={**sections, "chunk_context": "contextual"}
    )

    scores = [
        running_server.ask(knowledge_base_id, index_id=index["index_id"]).json()["chunks"][0][
            "score"
        ]
        for index in (plain, contextual)
    ]

    # Only the context names the refund, so without it the chunk is far from the question.
    assert scores == pytest.approx([0.0995, 1.0], abs=0.001)


def test_a_contender_can_turn_the_rescore_of_a_quantized_index_off(
    running_server: RunningServer,
    unique_name: Callable[[str], str],
    knowledge_base_id: str,
    compare: Callable[..., Comparison],
):
    # Qdrant keeps the full vectors of an index this small, so it would show no difference.
    store = running_server.client.post(
        "/infrastructure/connections",
        json={
            "infrastructure_type": "lancedb",
            "display_name": unique_name("quantized"),
            "settings": {"folder": unique_name("quantized")},
        },
    )
    in_store = {"vector_store_connection_id": store.raise_for_status().json()["connection_id"]}
    index = running_server.build_index(
        knowledge_base_id, options={"quantization": "int8"}, **in_store
    )

    comparison = compare(
        simple(rescore_quantized=False), shared={"index_id": index["index_id"], **in_store}
    )

    assert comparison.scores("plain") == pytest.approx([1.0, 1.0, 0.0099], abs=0.0001)
    assert comparison.scores("changed") != pytest.approx([1.0, 1.0, 0.0099], abs=0.0001)


@pytest.fixture
def edited_judge(running_server: RunningServer) -> Iterator[str]:
    instructions = "Is the answer right for a customer of the shop?"
    path = "/evaluators/judge/correctness_probability"
    edited = {
        "instructions": instructions,
        "pass_criterion": "The customer can act on it.",
        "fail_criterion": "The customer can not act on it.",
    }
    running_server.client.put(path, json=edited).raise_for_status()
    yield instructions
    running_server.client.delete(path).raise_for_status()


def test_an_edited_judge_prompt_scores_the_next_experiment(
    running_lane: Lane, edited_judge: str, compare: Callable[..., Comparison]
):
    compare({})

    assert edited_judge in running_lane.requests_to("systemone")[-1].body


def test_a_provider_connection_never_gets_more_runs_than_its_limit(
    start_server: Callable[..., RunningServer], lane: Lane, unique_name: Callable[[str], str]
):
    server = start_server({"PROVIDER_MAX_CONCURRENT_RUNS_PER_CONNECTION": "1"})
    knowledge_base_id = unique_name("limit")
    server.publish_documents(knowledge_base_id, FILES)
    server.build_index(knowledge_base_id)
    testset_id = server.create_testset(knowledge_base_id, [QUESTION])
    lane.pace("chat/completions", median_milliseconds=300, sigma=0.01)

    server.run_experiment(
        knowledge_base=knowledge_base_id,
        testset=testset_id,
        contenders={"one": "careful", "two": "careful", "three": "careful"},
        max_concurrent_runs=3,
    )

    [first, second, third] = [
        (started, ended) for started, ended in lane.call_times() if ended - started >= 250
    ]
    assert first[1] <= second[0]
    assert second[1] <= third[0]


def test_two_index_builds_fill_their_own_limit_of_a_connection_and_never_pass_it(
    start_server: Callable[..., RunningServer], lane: Lane, unique_name: Callable[[str], str]
):
    server = start_server(
        {
            "EMBEDDING_MAX_CONCURRENT_REQUESTS": "3",
            "PROVIDER_MAX_CONCURRENT_RUNS_PER_CONNECTION": "1",
        }
    )
    documents = {f"refund-{number}.md": f"Refund {number}." for number in range(6)}
    first, second = unique_name("first"), unique_name("second")
    server.publish_documents(first, documents)
    server.publish_documents(second, documents)
    lane.pace("embeddings", median_milliseconds=500, sigma=0.01)

    first_index = server.start_index_build(first)
    second_index = server.start_index_build(second)
    server.settled_index(first, first_index)
    server.settled_index(second, second_index)

    assert most_at_once(lane.call_times()) == 3


def most_at_once(calls: Sequence[tuple[float, float]]) -> int:
    return max(sum(started <= moment < ended for started, ended in calls) for moment, _ in calls)


def test_a_better_experiment_shows_a_gain_against_the_older_one(
    running_server: RunningServer, knowledge_base_id: str, testset_id: str
):
    older, newer = (
        str(
            running_server.run_experiment(
                knowledge_base=knowledge_base_id, testset=testset_id, contenders={"only": model}
            )["experiment_id"]
        )
        for model in ("careless", "careful")
    )

    comparison = running_server.client.get(
        f"/experiments/{newer}/comparison", params={"baseline_experiment_id": older}
    ).json()

    [difference] = comparison["scorecard_differences"]
    assert difference["metric_deltas"]["correctness_probability"] == pytest.approx(0.9)

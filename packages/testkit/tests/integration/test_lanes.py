"""The WireMock lanes that stand in for the paid providers.

Catches:
- a test that sees the requests or the fault of another test
- a one-time fault that works only on the first run of a container
- queued answers that arrive in another order
- a fault mapping that answers like a healthy provider
- a paced provider that answers at once, or with another answer
"""

import httpx
import pytest

from ragson_testkit.stack import TestStack
from ragson_testkit.wiremock import Lane

QUESTION = {"model": "topic-embedding", "input": ["How long does a refund take?"]}


def embed(lane: Lane, scenario: str = "ok") -> httpx.Response:
    return httpx.post(f"{lane.base_url(scenario)}/embeddings", json=QUESTION, timeout=2)


def neighbor_of(lane: Lane, stack: TestStack) -> Lane:
    return Lane(
        server_url=f"http://{stack.address('wiremock', 8080)}", lane_id=f"{lane.lane_id}_neighbor"
    )


def test_a_lane_records_only_its_own_requests(lane: Lane, stack: TestStack) -> None:
    embed(lane)
    embed(neighbor_of(lane, stack))

    assert [request.url for request in lane.requests_to("embeddings")] == [
        f"/lanes/{lane.lane_id}/ok/v1/embeddings"
    ]


def test_a_one_time_fault_hits_one_request_of_one_lane(lane: Lane, stack: TestStack) -> None:
    neighbor = neighbor_of(lane, stack)
    lane.fail_once("embeddings", status=429)

    statuses = [embed(neighbor).status_code, embed(lane).status_code, embed(lane).status_code]

    assert statuses == [200, 429, 200]


def test_queued_answers_arrive_in_order_before_the_usual_one(lane: Lane) -> None:
    lane.answer_next("embeddings", {"page": 1})
    lane.answer_next("embeddings", {"page": 2})

    answers = [embed(lane).json(), embed(lane).json(), embed(lane).json()["object"]]

    assert answers == [{"page": 1}, {"page": 2}, "list"]


def test_the_vector_of_a_text_is_its_topic(lane: Lane) -> None:
    answer = httpx.post(
        f"{lane.base_url()}/embeddings",
        json={"input": ["the refund rule", "the shipping cost", "the office plants"]},
    )

    assert [row["embedding"] for row in answer.json()["data"]] == [
        [1, 0, 0.1],
        [0, 1, 0.1],
        [0, 0, 0.1],
    ]


@pytest.mark.parametrize(
    ("scenario", "status"),
    [("unauthorized", 401), ("rate-limited", 429), ("server-error", 500)],
)
@pytest.mark.parametrize("route", ["v1/embeddings", "v1/batches", "api/v2/parse"])
def test_a_refusal_answers_on_every_route(
    lane: Lane, scenario: str, status: int, route: str
) -> None:
    answer = httpx.post(f"{lane.root_url(scenario)}/{route}", json={})

    assert answer.status_code == status


def test_a_reset_and_a_slow_provider_give_no_answer(lane: Lane) -> None:
    with pytest.raises(httpx.RemoteProtocolError):
        embed(lane, "connection-reset")
    with pytest.raises(httpx.ReadTimeout):
        embed(lane, "slow")


def test_an_unreadable_answer_still_has_a_success_status(lane: Lane) -> None:
    malformed = embed(lane, "malformed")
    empty = embed(lane, "empty")

    assert (malformed.status_code, empty.status_code) == (200, 200)
    assert empty.json() == {}
    with pytest.raises(ValueError, match="Expecting value"):
        malformed.json()


def test_a_paced_route_waits_and_keeps_its_usual_answer(lane: Lane) -> None:
    usual_answer = embed(lane).json()
    lane.pace("embeddings", median_milliseconds=300, sigma=0.01)

    paced_answer = embed(lane).json()

    [_, (started, ended)] = lane.call_times()
    assert paced_answer == usual_answer
    assert ended - started >= 250

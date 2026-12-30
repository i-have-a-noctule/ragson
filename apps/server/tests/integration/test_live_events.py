"""The live activity of a test set generation.

Catches:
- an event that a lost connection hides for ever
- a reconnect that shows the old events again
- a stream that stays open after the generation ends
"""

from collections.abc import Callable

from ragson_testkit.server import RunningServer
from ragson_testkit.wiremock import Lane


def event_lines(stream: str, field: str) -> list[str]:
    prefix = f"{field}: "
    return [line.removeprefix(prefix) for line in stream.splitlines() if line.startswith(prefix)]


def test_a_reconnect_continues_after_the_last_event_that_arrived(
    start_server: Callable[..., RunningServer], lane: Lane, unique_name: Callable[[str], str]
):
    server = start_server(
        {
            "PROVIDER_MAX_ATTEMPTS": "1",
            "TESTSET_GENERATION_RATE_LIMIT_WAIT_SECONDS": "[1, 1, 1]",
        }
    )
    knowledge_base_id = unique_name("refunds")
    server.publish_documents(knowledge_base_id, {"refunds.md": "A refund takes five days."})
    server.build_index(knowledge_base_id)
    # Each refused call is one event of the stream: the wait for the provider.
    lane.fail_once("chat/completions", status=429)
    lane.fail_once("chat/completions", status=429)
    lane.fail_once("chat/completions", status=429)
    generation = server.client.post(
        "/testsets/generations", json={"knowledge_base_id": knowledge_base_id, "depth": "quick"}
    )
    path = f"/testsets/generations/{generation.raise_for_status().json()['generation_id']}/events"

    whole_stream = server.client.get(path).text
    event_ids = event_lines(whole_stream, "id")
    reconnected = server.client.get(path, headers={"Last-Event-ID": event_ids[0]}).text

    assert len(event_ids) >= 3
    assert whole_stream.count("rate_limit_wait") == 3
    assert event_lines(reconnected, "id") == event_ids[1:]
    assert event_lines(reconnected, "event")[-1] == "settled"

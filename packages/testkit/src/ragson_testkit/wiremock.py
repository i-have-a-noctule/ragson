import json
import re
from collections import Counter
from collections.abc import Generator, Mapping, Sequence
from contextlib import contextmanager
from datetime import UTC, datetime

import httpx
from pydantic import BaseModel, ConfigDict, Field, JsonValue, TypeAdapter

from ragson_testkit.waiting import wait_until

LANES_PATH = "/lanes"
API_VERSION_PATH = "/v1"
# The fixed mappings use 2 and higher, so a one-time answer always comes first.
ONE_TIME_ANSWER_PRIORITY = 1
# The priority of a WireMock mapping that names none.
DEFAULT_PRIORITY = 5
FIRST_STATE = "Started"
RETRY_AT_ONCE = {"Retry-After": "0"}
NO_HEADERS: Mapping[str, str] = {}


class RecordedRequest(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    method: str
    url: str
    headers: dict[str, str]
    body: str
    logged_at: int = Field(alias="loggedDate")


class Timing(BaseModel):
    # Absent while the answer is on its way.
    total_time: int | None = Field(default=None, alias="totalTime")


class ServedRequest(BaseModel):
    request: RecordedRequest
    timing: Timing


class FixedMapping(BaseModel):
    priority: int = DEFAULT_PRIORITY
    request: dict[str, JsonValue]
    response: dict[str, JsonValue]


RECORDED_REQUESTS = TypeAdapter(list[RecordedRequest])
SERVED_REQUESTS = TypeAdapter(list[ServedRequest])
MAPPINGS = TypeAdapter(list[FixedMapping])


class Lane:
    """A private part of the provider container.

    The lane id is in each address, so a test never sees the requests or the faults of another one.
    """

    def __init__(self, *, server_url: str, lane_id: str) -> None:
        self.lane_id = lane_id
        self._server_url = server_url
        self._queued_answers: Counter[str] = Counter()

    def root_url(self, scenario: str = "ok") -> str:
        """The address for a client that adds its own version path, as the document parsers do."""
        return f"{self._server_url}{LANES_PATH}/{self.lane_id}/{scenario}"

    def base_url(self, scenario: str = "ok") -> str:
        return f"{self.root_url(scenario)}{API_VERSION_PATH}"

    def requests_to(self, route: str) -> list[RecordedRequest]:
        """The requests of this lane to one route, such as `embeddings`, the oldest first."""
        return self._recorded(self._path_pattern(route))

    async def wait_for_requests(self, route: str, count: int = 1) -> None:
        """Waits until the provider received this many requests to the route."""

        async def have_arrived() -> bool:
            return len(self.requests_to(route)) >= count

        await wait_until(have_arrived, waits_for=f"request {count} to {route}")

    def fail_once(
        self, route: str, *, status: int, headers: Mapping[str, str] = RETRY_AT_ONCE
    ) -> None:
        """The next request to the route fails, and the ones after it get their usual answer."""
        self.answer_next(
            route,
            {"error": {"message": "one-time fault", "code": str(status)}},
            status=status,
            headers=headers,
        )

    @contextmanager
    def failing_requests_with(self, text: str, route: str, *, status: int) -> Generator[None]:
        """Every request to the route that holds the text fails until the block ends.

        The one-time answers go by arrival, so they can not say which of two requests that are
        sent at the same time fails.
        """
        mapping = self._admin(
            "/mappings",
            {
                "priority": ONE_TIME_ANSWER_PRIORITY,
                "request": {
                    "method": "ANY",
                    "urlPathPattern": self._path_pattern(route),
                    "bodyPatterns": [{"contains": text}],
                },
                "response": {
                    "status": status,
                    "headers": {"Content-Type": "application/json", **RETRY_AT_ONCE},
                    "jsonBody": {"error": {"message": "lasting fault", "code": str(status)}},
                },
            },
        ).json()
        try:
            yield
        finally:
            httpx.delete(f"{self._server_url}/__admin/mappings/{mapping['id']}").raise_for_status()

    def answer_next(
        self,
        route: str,
        body: JsonValue,
        *,
        status: int = 200,
        headers: Mapping[str, str] = NO_HEADERS,
        delay_seconds: float = 0,
    ) -> None:
        """One request to the route gets this answer. Several calls queue up in their order."""
        self._queue(
            route,
            {
                "status": status,
                "fixedDelayMilliseconds": round(delay_seconds * 1000),
                "headers": {"Content-Type": "application/json", **headers},
                "jsonBody": body,
            },
        )

    def stream_next(self, route: str, events: Sequence[JsonValue]) -> None:
        """One request to the route gets these server-sent events, and then the stream ends."""
        self._queue(
            route,
            {
                "status": 200,
                "headers": {"Content-Type": "text/event-stream"},
                "body": "".join(f"data: {json.dumps(event)}\n\n" for event in events),
            },
        )

    def drop_next(self, route: str) -> None:
        """The provider receives one request to the route and closes the connection."""
        self._queue(route, {"fault": "CONNECTION_RESET_BY_PEER"})

    def pace(self, route: str, *, median_milliseconds: float, sigma: float) -> None:
        """Each healthy answer of the route waits a lognormal time, as a real provider does.

        The lane gets its own slow copies of the fixed answers. WireMock prefers the newest of two
        mappings with one priority, so the copies win.
        """
        fixed_path = f"{LANES_PATH}/[^/]+/ok{API_VERSION_PATH}/{route}"
        listed = httpx.get(f"{self._server_url}/__admin/mappings").raise_for_status()
        for mapping in MAPPINGS.validate_python(listed.json()["mappings"]):
            if mapping.request.get("urlPathPattern") != fixed_path:
                continue
            self._admin(
                "/mappings",
                {
                    "priority": mapping.priority,
                    "request": {
                        **mapping.request,
                        "urlPathPattern": self._path_pattern(route),
                    },
                    "response": {
                        **mapping.response,
                        "delayDistribution": {
                            "type": "lognormal",
                            "median": median_milliseconds,
                            "sigma": sigma,
                        },
                    },
                },
            )

    def call_times(self) -> list[tuple[float, float]]:
        """When each answered request of this lane started and ended, in ms, the oldest first."""
        requests = self._recorded(f"{LANES_PATH}/{self.lane_id}/.*")
        if not requests:
            return []
        # Only the full journal holds the end of a request, and it holds every lane of the run.
        first_second = datetime.fromtimestamp(requests[0].logged_at // 1000, UTC)
        listed = httpx.get(
            f"{self._server_url}/__admin/requests", params={"since": first_second.isoformat()}
        ).raise_for_status()
        events = SERVED_REQUESTS.validate_python(listed.json()["requests"])
        return sorted(
            (event.request.logged_at, event.request.logged_at + event.timing.total_time)
            for event in events
            if event.timing.total_time is not None
            and event.request.url.startswith(f"{LANES_PATH}/{self.lane_id}/")
        )

    def _recorded(self, path_pattern: str) -> list[RecordedRequest]:
        found = self._admin("/requests/find", {"method": "ANY", "urlPathPattern": path_pattern})
        requests = RECORDED_REQUESTS.validate_python(found.json()["requests"])
        return sorted(requests, key=lambda request: request.logged_at)

    def _queue(self, route: str, response: JsonValue) -> None:
        position = self._queued_answers[route]
        self._queued_answers[route] += 1
        self._admin(
            "/mappings",
            {
                "priority": ONE_TIME_ANSWER_PRIORITY,
                # WireMock keeps scenarios for the whole container, so the name holds the lane.
                "scenarioName": f"{self.lane_id}:{route}",
                "requiredScenarioState": str(position) if position else FIRST_STATE,
                "newScenarioState": str(position + 1),
                "request": {"method": "ANY", "urlPathPattern": self._path_pattern(route)},
                "response": response,
            },
        )

    def _path_pattern(self, route: str) -> str:
        return f"{LANES_PATH}/{self.lane_id}/[^/]+/(.*/)?{re.escape(route)}"

    def _admin(self, path: str, body: Mapping[str, object]) -> httpx.Response:
        response = httpx.post(f"{self._server_url}/__admin{path}", json=body)
        response.raise_for_status()
        return response

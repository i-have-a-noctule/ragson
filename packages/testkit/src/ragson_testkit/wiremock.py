import re
from collections import Counter
from collections.abc import Mapping

import httpx
from pydantic import BaseModel, ConfigDict, Field, JsonValue, TypeAdapter

LANES_PATH = "/lanes"
API_VERSION_PATH = "/v1"
# The fixed mappings use 2 and higher, so a one-time answer always comes first.
ONE_TIME_ANSWER_PRIORITY = 1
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


RECORDED_REQUESTS = TypeAdapter(list[RecordedRequest])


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
        found = self._admin(
            "/requests/find", {"method": "ANY", "urlPathPattern": self._path_pattern(route)}
        )
        requests = RECORDED_REQUESTS.validate_python(found.json()["requests"])
        return sorted(requests, key=lambda request: request.logged_at)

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

    def drop_next(self, route: str) -> None:
        """The provider receives one request to the route and closes the connection."""
        self._queue(route, {"fault": "CONNECTION_RESET_BY_PEER"})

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

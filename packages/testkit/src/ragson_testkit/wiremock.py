import re
from collections.abc import Mapping

import httpx
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter

LANES_PATH = "/lanes"
API_VERSION_PATH = "/v1"
# The fixed mappings use 2 and higher, so a one-time fault always answers first.
ONE_TIME_FAULT_PRIORITY = 1
RETRY_AT_ONCE = {"Retry-After": "0"}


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
        self._admin(
            "/mappings",
            {
                "priority": ONE_TIME_FAULT_PRIORITY,
                # WireMock keeps scenarios for the whole container, so the name holds the lane.
                "scenarioName": f"{self.lane_id}:{route}",
                "requiredScenarioState": "Started",
                "newScenarioState": "failed",
                "request": {"method": "ANY", "urlPathPattern": self._path_pattern(route)},
                "response": {
                    "status": status,
                    "headers": {"Content-Type": "application/json", **headers},
                    "jsonBody": {"error": {"message": "one-time fault", "code": str(status)}},
                },
            },
        )

    def _path_pattern(self, route: str) -> str:
        return f"{LANES_PATH}/{self.lane_id}/[^/]+/(.*/)?{re.escape(route)}"

    def _admin(self, path: str, body: Mapping[str, object]) -> httpx.Response:
        response = httpx.post(f"{self._server_url}/__admin{path}", json=body)
        response.raise_for_status()
        return response

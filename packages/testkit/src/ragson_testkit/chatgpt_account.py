from datetime import UTC, datetime, timedelta
from importlib import import_module
from urllib.parse import parse_qs, urlsplit

import httpx
from pydantic import JsonValue

from ragson_testkit.server import RunningServer
from ragson_testkit.wiremock import Lane

KEY_ID = "openai-key"
KEY_BITS = 2048
PUBLIC_EXPONENT = 65537
TOKEN_ROUTE = "oauth/token"
REVOKE_ROUTE = "oauth/revoke"
SIGNING_KEYS_ROUTE = ".well-known/jwks.json"
ISSUED_CLIENT_ID = "issued-client"
PLAN_SCOPE = "chatgpt.tokens.use.direct"
ONE_HOUR_SECONDS = 3600
CONSOLE = "http://localhost:5174"
SIGN_IN = "/providers/chatgpt-plan/sign-in"
CALLBACK = "/providers/chatgpt-plan/callback"
RESPONSES_ROUTE = "chatgpt/responses"
PLAN_LIMIT: dict[str, JsonValue] = {
    "error": {
        "code": "subscription_sharing_usage_limit_exceeded",
        "message": "The usage limit was reached.",
    }
}


class ChatGPTAccount:
    """An account at a stand-in for OpenAI, which signs real identity tokens and lives in a lane."""

    def __init__(self, lane: Lane) -> None:
        # The CLI has neither library, and only the tests of the server use this account.
        self._jwt = import_module("jwt")
        rsa = import_module("cryptography.hazmat.primitives.asymmetric.rsa")
        self._lane = lane
        self._new_key = lambda: rsa.generate_private_key(PUBLIC_EXPONENT, KEY_BITS)
        self._signing_key = self._new_key()
        self.auth_base = f"{lane.base_url()}/auth"
        self.api_base = f"{lane.base_url()}/chatgpt"

    @property
    def settings(self) -> dict[str, str]:
        """The variables that point a server at this account."""
        return {"CHATGPT_PLAN_AUTH_BASE": self.auth_base, "CHATGPT_PLAN_API_BASE": self.api_base}

    def grant_sign_in(
        self,
        authorize_url: str,
        *,
        name: str = "first",
        subject: str = "user-1",
        scope: str = PLAN_SCOPE,
        expires_in: int = ONE_HOUR_SECONDS,
        signed_by_another_key: bool = False,
        **claims: JsonValue,
    ) -> dict[str, str]:
        """Accepts one trip to OpenAI and returns the query that the browser brings back."""
        sent = parse_qs(urlsplit(authorize_url).query)
        self._lane.answer_next(SIGNING_KEYS_ROUTE, {"keys": [self._public_key()]})
        self._lane.answer_next(
            TOKEN_ROUTE,
            {
                **tokens(name, expires_in=expires_in),
                "scope": scope,
                "id_token": self._jwt.encode(
                    {
                        "iss": self.auth_base,
                        "aud": ISSUED_CLIENT_ID,
                        "sub": subject,
                        "email": f"{subject}@example.com",
                        "nonce": sent["nonce"][0],
                        "exp": datetime.now(UTC) + timedelta(hours=1),
                        **claims,
                    },
                    self._new_key() if signed_by_another_key else self._signing_key,
                    algorithm="RS256",
                    headers={"kid": KEY_ID},
                ),
            },
        )
        return {"state": sent["state"][0], "code": "one-time-code", "client_id": ISSUED_CLIENT_ID}

    def connect_to(self, server: RunningServer) -> str:
        """Signs in on the server, as a browser does, and returns the id of the connection."""
        started = server.client.post(SIGN_IN, json={}, headers={"Origin": CONSOLE})
        address = str(started.raise_for_status().json()["authorize_url"])
        response = httpx.get(
            f"{server.base_url}{CALLBACK}",
            params=self.grant_sign_in(address),
            follow_redirects=False,
        )
        return parse_qs(urlsplit(response.headers["Location"]).query)["connectionId"][0]

    def reach_plan_limit_once(self) -> None:
        self._lane.answer_next(RESPONSES_ROUTE, PLAN_LIMIT, status=429)

    def grant_renewal(self, name: str, *, delay_seconds: float = 0) -> None:
        self._lane.answer_next(TOKEN_ROUTE, tokens(name), delay_seconds=delay_seconds)

    def refuse_renewal(self, code: str, *, status: int = 400) -> None:
        self._lane.answer_next(TOKEN_ROUTE, {"error": code}, status=status)

    def sent_refresh_tokens(self) -> list[str]:
        """The refresh token of each renewal that OpenAI received, the oldest first."""
        forms = [parse_qs(request.body) for request in self._lane.requests_to(TOKEN_ROUTE)]
        return [form["refresh_token"][0] for form in forms if "refresh_token" in form]

    def revoked_tokens(self) -> list[str]:
        requests = self._lane.requests_to(REVOKE_ROUTE)
        return [parse_qs(request.body)["token"][0] for request in requests]

    def _public_key(self) -> JsonValue:
        key: dict[str, JsonValue] = self._jwt.algorithms.RSAAlgorithm.to_jwk(
            self._signing_key.public_key(), as_dict=True
        )
        return {**key, "kid": KEY_ID, "alg": "RS256", "use": "sig"}


def tokens(name: str, *, expires_in: int = ONE_HOUR_SECONDS) -> dict[str, JsonValue]:
    return {
        "access_token": f"{name}-access",
        "refresh_token": f"{name}-refresh",
        "token_type": "Bearer",
        "expires_in": expires_in,
    }

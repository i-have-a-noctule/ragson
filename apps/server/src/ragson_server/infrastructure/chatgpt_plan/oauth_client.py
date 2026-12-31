import hmac
from base64 import urlsafe_b64encode
from collections.abc import Callable, Mapping
from datetime import timedelta
from hashlib import sha256
from urllib.parse import urlencode

import httpx
import jwt
from pydantic import SecretStr, ValidationError

from ragson_server.infrastructure.chatgpt_plan.errors import (
    ChatGPTAuthUnavailableError,
    ChatGPTSessionEndedError,
    ChatGPTSignInError,
)
from ragson_server.infrastructure.chatgpt_plan.schemas import (
    SCOPE_SEPARATOR,
    SCOPES,
    AuthorizationAttempt,
    ChatGPTSession,
    OAuthErrorResponse,
    TokenResponse,
    VerifiedIdentity,
)

PLAN_RESOURCE = "https://api.openai.com/v1"
AUTHORIZE_PATH = "/api/accounts/authorize"
TOKEN_PATH = "/api/accounts/oauth/token"
REVOKE_PATH = "/api/accounts/oauth/revoke"
SIGNING_KEYS_PATH = "/.well-known/jwks.json"
# The client id of an app that OpenAI does not know yet. The callback returns the issued one.
UNREGISTERED_CLIENT_ID = "dynamic_agent_client"
AGENT_NAME = "Ragson"
ID_TOKEN_ALGORITHM = "RS256"
REQUIRED_ID_TOKEN_CLAIMS = ["sub", "exp", "iss", "aud", "nonce"]
CLOCK_LEEWAY = timedelta(seconds=60)
REQUEST_TIMEOUT_SECONDS = 20.0
FINAL_RENEWAL_ERRORS = frozenset(
    {
        "invalid_grant",
        "invalid_refresh_token",
        "token_expired",
        "refresh_token_expired",
        "refresh_token_invalidated",
        "refresh_token_reused",
    }
)


def _code_challenge(code_verifier: SecretStr) -> str:
    digest = sha256(code_verifier.get_secret_value().encode()).digest()
    return urlsafe_b64encode(digest).rstrip(b"=").decode()


def _error_code(response: httpx.Response) -> str:
    try:
        code = OAuthErrorResponse.model_validate_json(response.content).code
    except ValidationError:
        code = None
    return code or f"status {response.status_code}"


class ChatGPTOAuthClient:
    """The sign-in service of OpenAI: a public client with PKCE, so it has no client secret."""

    def __init__(
        self, *, http_client: httpx.AsyncClient, host_id: Callable[[], str], auth_base: str
    ) -> None:
        """`host_id` is a call, so an installation that never signs in keeps no id."""
        self._http_client = http_client
        self._host_id = host_id
        self._auth_base = auth_base.rstrip("/")

    @property
    def issuer(self) -> str:
        return self._auth_base

    def authorize_url(
        self, attempt: AuthorizationAttempt, *, signed_in: ChatGPTSession | None
    ) -> str:
        identity = (
            {"client_id": UNREGISTERED_CLIENT_ID, "agent_name_hint": AGENT_NAME}
            if signed_in is None
            else {
                "client_id": signed_in.client_id,
                "id_token_hint": signed_in.id_token.get_secret_value(),
            }
        )
        parameters = {
            **identity,
            "ext_agent_host_id": self._host_id(),
            "response_type": "code",
            "redirect_uri": attempt.redirect_uri,
            "scope": SCOPE_SEPARATOR.join(SCOPES),
            "resource": PLAN_RESOURCE,
            "state": attempt.state,
            "nonce": attempt.nonce,
            "code_challenge_method": "S256",
            "code_challenge": _code_challenge(attempt.code_verifier),
        }
        return f"{self._auth_base}{AUTHORIZE_PATH}?{urlencode(parameters)}"

    async def exchanged(
        self, code: SecretStr, *, client_id: str, attempt: AuthorizationAttempt
    ) -> ChatGPTSession:
        response = await self._post(
            TOKEN_PATH,
            {
                "grant_type": "authorization_code",
                "client_id": client_id,
                "code": code.get_secret_value(),
                "redirect_uri": attempt.redirect_uri,
                "code_verifier": attempt.code_verifier.get_secret_value(),
                "resource": PLAN_RESOURCE,
            },
        )
        if not response.is_success:
            raise ChatGPTSignInError(f"OpenAI refused the sign-in: {_error_code(response)}")
        tokens = self._tokens_of(response)
        if tokens.refresh_token is None or tokens.id_token is None:
            raise ChatGPTSignInError("OpenAI returned an incomplete sign-in")
        identity = await self._verified_identity(
            tokens.id_token, client_id=client_id, nonce=attempt.nonce
        )
        return ChatGPTSession(
            client_id=client_id,
            subject=identity.subject,
            email=identity.email,
            access_token=tokens.access_token,
            refresh_token=tokens.refresh_token,
            id_token=tokens.id_token,
            scopes=tokens.scopes_or(SCOPES),
            expires_at=tokens.expires_at,
        )

    async def renewed(self, session: ChatGPTSession) -> ChatGPTSession:
        response = await self._post(
            TOKEN_PATH,
            {
                "grant_type": "refresh_token",
                "client_id": session.client_id,
                "refresh_token": session.refresh_token.get_secret_value(),
                "resource": PLAN_RESOURCE,
            },
        )
        if not response.is_success:
            code = _error_code(response)
            if code in FINAL_RENEWAL_ERRORS:
                raise ChatGPTSessionEndedError(reason=code)
            raise ChatGPTAuthUnavailableError(f"OpenAI did not renew the sign-in: {code}")
        tokens = self._tokens_of(response)
        return session.model_copy(
            update={
                "access_token": tokens.access_token,
                "refresh_token": tokens.refresh_token or session.refresh_token,
                "id_token": tokens.id_token or session.id_token,
                "scopes": tokens.scopes_or(session.scopes),
                "expires_at": tokens.expires_at,
            }
        )

    async def revoke(self, session: ChatGPTSession) -> None:
        response = await self._post(
            REVOKE_PATH,
            {
                "client_id": session.client_id,
                "token": session.refresh_token.get_secret_value(),
                "token_type_hint": "refresh_token",
            },
        )
        if not response.is_success:
            raise ChatGPTAuthUnavailableError(
                f"OpenAI did not revoke the sign-in: {_error_code(response)}"
            )

    async def _post(self, path: str, form: Mapping[str, str]) -> httpx.Response:
        try:
            return await self._http_client.post(
                f"{self._auth_base}{path}", data=form, timeout=REQUEST_TIMEOUT_SECONDS
            )
        except httpx.HTTPError as error:
            raise ChatGPTAuthUnavailableError(
                f"the sign-in service of OpenAI did not answer: {type(error).__name__}"
            ) from error

    def _tokens_of(self, response: httpx.Response) -> TokenResponse:
        try:
            return TokenResponse.model_validate_json(response.content)
        except ValidationError:
            # The error of pydantic repeats its input, which holds the tokens.
            raise ChatGPTAuthUnavailableError("the token answer of OpenAI is unreadable") from None

    async def _verified_identity(
        self, id_token: SecretStr, *, client_id: str, nonce: str
    ) -> VerifiedIdentity:
        signing_keys = await self._signing_keys()
        token = id_token.get_secret_value()
        try:
            key_id = jwt.get_unverified_header(token).get("kid", "")
            claims = jwt.decode(
                token,
                signing_keys[key_id],
                algorithms=[ID_TOKEN_ALGORITHM],
                audience=client_id,
                issuer=self.issuer,
                leeway=CLOCK_LEEWAY,
                options={"require": REQUIRED_ID_TOKEN_CLAIMS},
            )
            identity = VerifiedIdentity.model_validate(claims)
        except (jwt.PyJWTError, KeyError, ValidationError) as error:
            raise ChatGPTSignInError(
                f"the identity from OpenAI is not valid: {type(error).__name__}"
            ) from None
        if not hmac.compare_digest(identity.nonce.encode(), nonce.encode()):
            raise ChatGPTSignInError("the identity from OpenAI belongs to another sign-in")
        return identity

    async def _signing_keys(self) -> jwt.PyJWKSet:
        try:
            response = await self._http_client.get(
                f"{self._auth_base}{SIGNING_KEYS_PATH}", timeout=REQUEST_TIMEOUT_SECONDS
            )
            return jwt.PyJWKSet.from_json(response.raise_for_status().text)
        except (httpx.HTTPError, jwt.PyJWTError, ValueError) as error:
            raise ChatGPTAuthUnavailableError(
                f"the signing keys of OpenAI are not readable: {type(error).__name__}"
            ) from error

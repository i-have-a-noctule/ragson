import json
from datetime import UTC, datetime, timedelta

from pydantic import BaseModel, ConfigDict, Field, SecretStr, ValidationError

from ragson_sdk.core.schemas import FrozenModel
from ragson_server.infrastructure.chatgpt_plan.errors import ChatGPTSignInError

SESSION_SECRET_NAME = "chatgpt_session"
ACCOUNT_HINT_NAME = "account"
UNNAMED_ACCOUNT = "signed in"
PLAN_USAGE_SCOPE = "chatgpt.tokens.use.direct"
SCOPES = (
    "openid",
    "profile",
    "email",
    "offline_access",
    "resource.invoke",
    PLAN_USAGE_SCOPE,
)
SCOPE_SEPARATOR = " "


class ChatGPTSession(FrozenModel):
    client_id: str
    subject: str
    email: str | None
    access_token: SecretStr
    refresh_token: SecretStr
    id_token: SecretStr
    scopes: tuple[str, ...]
    expires_at: datetime

    @property
    def allows_plan_usage(self) -> bool:
        return PLAN_USAGE_SCOPE in self.scopes

    def expires_within(self, margin: timedelta) -> bool:
        return datetime.now(UTC) + margin >= self.expires_at

    def as_secrets(self) -> dict[str, str]:
        """The whole session as one secret, because a renewal changes its parts together."""
        plain_tokens = {
            "access_token": self.access_token.get_secret_value(),
            "refresh_token": self.refresh_token.get_secret_value(),
            "id_token": self.id_token.get_secret_value(),
        }
        return {SESSION_SECRET_NAME: json.dumps({**self.model_dump(mode="json"), **plain_tokens})}

    @property
    def hints(self) -> dict[str, str]:
        return {ACCOUNT_HINT_NAME: self.email or UNNAMED_ACCOUNT}

    @classmethod
    def from_secret(cls, secret: str | None) -> "ChatGPTSession":
        try:
            return cls.model_validate_json(secret or "")
        except ValidationError:
            # The error of pydantic repeats its input, which is the session.
            raise ChatGPTSignInError("the connection holds no ChatGPT sign-in") from None


class OAuthWireModel(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")


class TokenResponse(OAuthWireModel):
    access_token: SecretStr
    refresh_token: SecretStr | None = None
    id_token: SecretStr | None = None
    expires_in: int = Field(gt=0)
    scope: str | None = None

    @property
    def expires_at(self) -> datetime:
        return datetime.now(UTC) + timedelta(seconds=self.expires_in)

    def scopes_or(self, requested: tuple[str, ...]) -> tuple[str, ...]:
        """An absent scope means that OpenAI granted what the request asked for."""
        return requested if self.scope is None else tuple(self.scope.split())


class OAuthErrorDetail(OAuthWireModel):
    code: str | None = None


class OAuthErrorResponse(OAuthWireModel):
    error: str | OAuthErrorDetail

    @property
    def code(self) -> str | None:
        return self.error if isinstance(self.error, str) else self.error.code


class VerifiedIdentity(OAuthWireModel):
    subject: str = Field(alias="sub")
    nonce: str
    email: str | None = None


class AuthorizationAttempt(FrozenModel):
    """What one trip to OpenAI sends, and what its return must match."""

    state: str
    nonce: str
    code_verifier: SecretStr
    redirect_uri: str

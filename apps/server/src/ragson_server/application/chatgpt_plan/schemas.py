from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from pydantic import SecretStr

from ragson_sdk.core.schemas import FrozenModel
from ragson_server.infrastructure.chatgpt_plan.schemas import AuthorizationAttempt, ChatGPTSession

SignInFailure = Literal["declined", "failed", "plan_usage_missing", "wrong_account"]


class SignInCallback(FrozenModel):
    """What the browser brings back from OpenAI. Nothing in it is trusted before the state."""

    state: str
    code: SecretStr | None = None
    client_id: str | None = None
    issuer: str | None = None
    error: str | None = None


class SignInOutcome(FrozenModel):
    console_origin: str
    connection_id: str | None
    is_new_connection: bool
    failure: SignInFailure | None = None


@dataclass(frozen=True)
class ReauthorizedConnection:
    connection_id: str
    # None when the master key changed, so the saved session can not be read.
    session: ChatGPTSession | None
    account_hints: dict[str, str]

    def is_same_account(self, session: ChatGPTSession) -> bool:
        if self.session is None:
            return session.hints == self.account_hints
        return session.subject == self.session.subject


@dataclass(frozen=True)
class PendingSignIn:
    attempt: AuthorizationAttempt
    console_origin: str
    connection: ReauthorizedConnection | None
    expires_at: datetime

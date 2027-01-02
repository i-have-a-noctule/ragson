from datetime import UTC, datetime, timedelta

from ragson_server.application.chatgpt_plan.errors import UnknownSignInError
from ragson_server.application.chatgpt_plan.schemas import PendingSignIn, ReauthorizedConnection
from ragson_server.infrastructure.chatgpt_plan.schemas import AuthorizationAttempt

SIGN_IN_LIFETIME = timedelta(minutes=10)


class PendingSignIns:
    """The sign-ins that wait for the browser. A restart forgets them, and each one works once."""

    def __init__(self) -> None:
        self._by_state: dict[str, PendingSignIn] = {}

    def add(
        self,
        attempt: AuthorizationAttempt,
        *,
        console_origin: str,
        connection: ReauthorizedConnection | None,
    ) -> None:
        now = datetime.now(UTC)
        self._by_state = {
            state: pending for state, pending in self._by_state.items() if pending.expires_at > now
        }
        self._by_state[attempt.state] = PendingSignIn(
            attempt=attempt,
            console_origin=console_origin,
            connection=connection,
            expires_at=now + SIGN_IN_LIFETIME,
        )

    def take(self, state: str) -> PendingSignIn:
        pending = self._by_state.pop(state, None)
        if pending is None or pending.expires_at <= datetime.now(UTC):
            raise UnknownSignInError
        return pending

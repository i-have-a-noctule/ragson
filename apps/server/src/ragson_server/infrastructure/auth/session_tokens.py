from datetime import UTC, datetime, timedelta

import jwt
from pydantic import ValidationError

from ragson_server.infrastructure.auth.errors import InvalidSessionTokenError
from ragson_server.infrastructure.auth.schemas import (
    IssuedSessionToken,
    SessionClaims,
    SessionTokenPayload,
)

SESSION_TOKEN_ALGORITHM = "HS256"
SESSION_TOKEN_ISSUER = "ragson"
SESSION_TOKEN_AUDIENCE = "ragson-console"
REQUIRED_CLAIMS = ["sub", "ver", "iat", "exp", "iss", "aud"]
SESSION_SIGNING_KEY_FILE_NAME = "session-signing.key"
SESSION_SIGNING_KEY_BYTES = 32


class SessionTokenCodec:
    def __init__(
        self,
        *,
        signing_key: bytes,
        remembered_lifetime: timedelta,
        unremembered_lifetime: timedelta,
    ) -> None:
        self._signing_key = signing_key
        self._remembered_lifetime = remembered_lifetime
        self._unremembered_lifetime = unremembered_lifetime

    @property
    def remembered_lifetime(self) -> timedelta:
        return self._remembered_lifetime

    def issue(
        self, *, username: str, session_version: int, remember_device: bool, now: datetime
    ) -> IssuedSessionToken:
        lifetime = self._remembered_lifetime if remember_device else self._unremembered_lifetime
        expires_at = now + lifetime
        token = jwt.encode(
            {
                "sub": username,
                "ver": session_version,
                "rem": remember_device,
                "iat": now,
                "exp": expires_at,
                "iss": SESSION_TOKEN_ISSUER,
                "aud": SESSION_TOKEN_AUDIENCE,
            },
            self._signing_key,
            algorithm=SESSION_TOKEN_ALGORITHM,
        )
        return IssuedSessionToken(
            username=username, token=token, remember_device=remember_device, expires_at=expires_at
        )

    def read(self, token: str) -> SessionClaims:
        try:
            decoded_claims = jwt.decode(
                token,
                self._signing_key,
                algorithms=[SESSION_TOKEN_ALGORITHM],
                audience=SESSION_TOKEN_AUDIENCE,
                issuer=SESSION_TOKEN_ISSUER,
                options={"require": REQUIRED_CLAIMS},
            )
            payload = SessionTokenPayload.model_validate(decoded_claims)
        except (jwt.PyJWTError, ValidationError) as error:
            raise InvalidSessionTokenError(reason=type(error).__name__) from error
        return SessionClaims(
            username=payload.sub,
            session_version=payload.ver,
            remember_device=payload.rem,
            issued_at=datetime.fromtimestamp(payload.iat, UTC),
            expires_at=datetime.fromtimestamp(payload.exp, UTC),
        )

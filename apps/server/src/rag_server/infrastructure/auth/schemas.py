from datetime import datetime

from pydantic import BaseModel

from rag_sdk.core.schemas import FrozenModel


class StoredAdminAccount(FrozenModel):
    username: str
    password_hash: str
    session_version: int
    created_at: datetime
    updated_at: datetime


class SessionClaims(FrozenModel):
    username: str
    session_version: int
    issued_at: datetime
    expires_at: datetime


class IssuedSessionToken(FrozenModel):
    username: str
    token: str
    expires_at: datetime


class SessionTokenPayload(BaseModel):
    sub: str
    ver: int
    iat: int
    exp: int

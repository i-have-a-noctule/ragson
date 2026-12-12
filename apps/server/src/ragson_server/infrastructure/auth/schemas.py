from datetime import datetime

from pydantic import BaseModel

from ragson_sdk.core.schemas import FrozenModel


class StoredAdminAccount(FrozenModel):
    username: str
    password_hash: str
    session_version: int
    created_at: datetime
    updated_at: datetime


class SessionClaims(FrozenModel):
    username: str
    session_version: int
    remember_device: bool
    issued_at: datetime
    expires_at: datetime


class IssuedSessionToken(FrozenModel):
    username: str
    token: str
    remember_device: bool
    expires_at: datetime


class SessionTokenPayload(BaseModel):
    sub: str
    ver: int
    rem: bool = True
    iat: int
    exp: int

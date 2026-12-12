from pydantic import SecretStr

from ragson_sdk.core.schemas import FrozenModel


class AdminCredentials(FrozenModel):
    username: str
    password: SecretStr
    remember_device: bool


class PasswordChange(FrozenModel):
    current_password: SecretStr
    new_password: SecretStr


class AuthState(FrozenModel):
    setup_required: bool
    username: str | None


class AdminSession(FrozenModel):
    username: str
    session_version: int
    remember_device: bool
    needs_renewal: bool

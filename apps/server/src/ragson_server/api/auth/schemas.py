from pydantic import SecretStr

from ragson_sdk.core.schemas import FrozenModel


class SetupBody(FrozenModel):
    setup_token: SecretStr
    username: str
    password: SecretStr
    remember_device: bool = True


class SignInBody(FrozenModel):
    username: str
    password: SecretStr
    remember_device: bool = True


class PasswordChangeBody(FrozenModel):
    current_password: SecretStr
    new_password: SecretStr


class AuthSessionResponse(FrozenModel):
    setup_required: bool
    signed_in: bool
    username: str | None
    remember_device_days: int

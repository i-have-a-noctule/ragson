from pydantic import SecretStr

from rag_sdk.core.schemas import FrozenModel


class SetupBody(FrozenModel):
    setup_token: SecretStr
    username: str
    password: SecretStr


class SignInBody(FrozenModel):
    username: str
    password: SecretStr


class PasswordChangeBody(FrozenModel):
    current_password: SecretStr
    new_password: SecretStr


class AuthSessionResponse(FrozenModel):
    setup_required: bool
    signed_in: bool
    username: str | None

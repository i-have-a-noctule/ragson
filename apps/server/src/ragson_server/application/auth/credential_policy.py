import re

from ragson_server.application.auth.errors import PasswordPolicyError, UsernamePolicyError

PASSWORD_MINIMUM_CHARACTERS = 12
PASSWORD_MAXIMUM_BYTES = 72
PASSWORD_ENCODING = "utf-8"
USERNAME_MINIMUM_CHARACTERS = 3
USERNAME_MAXIMUM_CHARACTERS = 64
USERNAME_PATTERN = re.compile(
    rf"[A-Za-z0-9._-]{{{USERNAME_MINIMUM_CHARACTERS},{USERNAME_MAXIMUM_CHARACTERS}}}"
)


def check_password(password: str) -> None:
    is_long_enough = len(password) >= PASSWORD_MINIMUM_CHARACTERS
    fits_the_hash_input = len(password.encode(PASSWORD_ENCODING)) <= PASSWORD_MAXIMUM_BYTES
    if not (is_long_enough and fits_the_hash_input):
        raise PasswordPolicyError(
            minimum_characters=PASSWORD_MINIMUM_CHARACTERS, maximum_bytes=PASSWORD_MAXIMUM_BYTES
        )


def check_username(username: str) -> None:
    if USERNAME_PATTERN.fullmatch(username) is None:
        raise UsernamePolicyError(
            minimum_characters=USERNAME_MINIMUM_CHARACTERS,
            maximum_characters=USERNAME_MAXIMUM_CHARACTERS,
        )

from functools import cached_property

import bcrypt

BCRYPT_COST = 12
PASSWORD_ENCODING = "utf-8"
HASH_ENCODING = "ascii"
DUMMY_PASSWORD = b"ragson-unknown-username"


class BcryptPasswordHasher:
    def __init__(self, *, cost: int = BCRYPT_COST) -> None:
        self._cost = cost

    def hash(self, password: str) -> str:
        password_hash = bcrypt.hashpw(
            password.encode(PASSWORD_ENCODING), bcrypt.gensalt(rounds=self._cost)
        )
        return password_hash.decode(HASH_ENCODING)

    def verify(self, password: str, password_hash: str) -> bool:
        try:
            return bcrypt.checkpw(
                password.encode(PASSWORD_ENCODING), password_hash.encode(HASH_ENCODING)
            )
        except ValueError:
            return False

    def verify_dummy(self, password: str) -> None:
        self.verify(password, self._dummy_hash)

    @cached_property
    def _dummy_hash(self) -> str:
        return bcrypt.hashpw(DUMMY_PASSWORD, bcrypt.gensalt(rounds=self._cost)).decode(
            HASH_ENCODING
        )

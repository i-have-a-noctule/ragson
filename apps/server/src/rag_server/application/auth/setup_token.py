import hmac
import secrets
import threading

SETUP_PATH = "/setup"
SETUP_TOKEN_BYTES = 16
SETUP_TOKEN_ENCODING = "utf-8"
BANNER_RULE = "═" * 64


class SetupTokenHolder:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._token: str | None = None

    def issue(self) -> str:
        with self._lock:
            self._token = secrets.token_hex(SETUP_TOKEN_BYTES)
            return self._token

    def matches(self, claimed_token: str) -> bool:
        with self._lock:
            expected_token = self._token
        if expected_token is None:
            return False
        return hmac.compare_digest(
            claimed_token.encode(SETUP_TOKEN_ENCODING), expected_token.encode(SETUP_TOKEN_ENCODING)
        )

    def clear(self) -> None:
        with self._lock:
            self._token = None


def setup_banner(setup_token: str, *, setup_url: str) -> str:
    return (
        f"\n{BANNER_RULE}\n"
        " Ragson has no admin yet.\n"
        f" Open {setup_url} and enter this setup token:\n\n"
        f"     {setup_token}\n\n"
        " The token works once. A restart prints a new one.\n"
        f"{BANNER_RULE}\n\n"
    )

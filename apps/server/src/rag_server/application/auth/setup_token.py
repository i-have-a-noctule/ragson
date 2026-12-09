import hmac
import os
import secrets
import threading
from pathlib import Path

from rag_server.logging_config import get_logger

SETUP_PATH = "/setup"
SETUP_TOKEN_BYTES = 16
SETUP_TOKEN_ENCODING = "utf-8"
SETUP_TOKEN_FILE_NAME = "setup-token"
SETUP_TOKEN_FILE_MODE = 0o600
BANNER_RULE = "═" * 64

logger = get_logger(__name__)


class SetupTokenHolder:
    def __init__(self, *, token_file: Path | None = None) -> None:
        self._lock = threading.Lock()
        self._token: str | None = None
        self._token_file = token_file

    def issue(self) -> str:
        with self._lock:
            self._token = secrets.token_hex(SETUP_TOKEN_BYTES)
            self._write_token_file(self._token)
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
            self._remove_token_file()

    def _remove_token_file(self) -> None:
        if self._token_file is None:
            return
        try:
            self._token_file.unlink(missing_ok=True)
        except OSError:
            logger.warning("setup_token_file_not_removed", token_file=str(self._token_file))

    def _write_token_file(self, token: str) -> None:
        # The file is a copy for `ragson setup`; matches() trusts only the token in memory.
        if self._token_file is None:
            return
        try:
            self._token_file.parent.mkdir(parents=True, exist_ok=True)
            self._token_file.unlink(missing_ok=True)
            descriptor = os.open(
                self._token_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, SETUP_TOKEN_FILE_MODE
            )
            with os.fdopen(descriptor, "w", encoding=SETUP_TOKEN_ENCODING) as token_file:
                token_file.write(token)
        except OSError:
            logger.warning("setup_token_file_not_written", token_file=str(self._token_file))


def setup_banner(setup_token: str, *, setup_url: str) -> str:
    return (
        f"\n{BANNER_RULE}\n"
        " Ragson has no admin yet.\n"
        f" Open {setup_url} and enter this setup token:\n\n"
        f"     {setup_token}\n\n"
        " The token works once. A restart prints a new one.\n"
        " In a terminal, `uv run --project apps/agent-interface ragson setup` reads it for you.\n"
        f"{BANNER_RULE}\n\n"
    )

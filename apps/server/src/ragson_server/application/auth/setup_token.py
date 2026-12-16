import hmac
import os
import secrets
from pathlib import Path

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_server.logging_config import get_logger

SETUP_PATH = "/setup"
SETUP_TOKEN_BYTES = 16
SETUP_TOKEN_ENCODING = "utf-8"
SETUP_TOKEN_FILE_NAME = "setup-token"
SETUP_TOKEN_FILE_MODE = 0o600
BANNER_RULE = "═" * 64

logger = get_logger(__name__)


class SetupTokenHolder:
    def __init__(self, *, token_file: Path | None = None) -> None:
        self._token: str | None = None
        self._token_file = token_file

    async def issue(self) -> str:
        token = secrets.token_hex(SETUP_TOKEN_BYTES)
        self._token = token
        await run_blocking(BlockingPool.FILES_AND_CPU, self._write_token_file, token)
        return token

    def matches(self, claimed_token: str) -> bool:
        expected_token = self._token
        if expected_token is None:
            return False
        return hmac.compare_digest(
            claimed_token.encode(SETUP_TOKEN_ENCODING), expected_token.encode(SETUP_TOKEN_ENCODING)
        )

    async def clear(self) -> None:
        self._token = None
        await run_blocking(BlockingPool.FILES_AND_CPU, self._remove_token_file)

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


def setup_link(setup_token: str, *, console_origin: str) -> str:
    # A browser never sends the fragment, so the token stays out of every access log.
    return f"{console_origin}{SETUP_PATH}#token={setup_token}"


def setup_banner(link: str) -> str:
    return (
        f"\n{BANNER_RULE}\n"
        " Ragson has no admin yet.\n"
        " Open this link to create the admin:\n\n"
        f"     {link}\n\n"
        " The link works once. A restart prints a new one.\n"
        f"{BANNER_RULE}\n\n"
    )

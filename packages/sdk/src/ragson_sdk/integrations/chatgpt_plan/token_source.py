from typing import Protocol

from pydantic import SecretStr


class AccessTokenSource(Protocol):
    """The live access token of one ChatGPT account, read again for each call."""

    async def current(self) -> SecretStr: ...

    async def renewed(self, *, rejected: SecretStr) -> SecretStr:
        """A token to use in place of the one that OpenAI rejected."""
        ...

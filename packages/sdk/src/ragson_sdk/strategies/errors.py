from typing import override

from ragson_sdk.core.errors import RagSdkError


class StrategyError(RagSdkError):
    pass


class UnknownStrategyError(StrategyError, KeyError):
    def __init__(self, *, strategy: str) -> None:
        self.strategy = strategy
        super().__init__(strategy)

    @override
    def __str__(self) -> str:
        return f"unknown strategy: {self.strategy}"


class StrategyUnavailableError(StrategyError):
    def __init__(self, *, strategy: str, reason: str) -> None:
        self.strategy = strategy
        self.reason = reason
        super().__init__(f"strategy {strategy} is unavailable: {reason}")


class EnrichmentUnsupportedError(StrategyError):
    def __init__(self, *, strategy: str, techniques: tuple[str, ...]) -> None:
        self.strategy = strategy
        self.techniques = techniques
        super().__init__(
            f"strategy {strategy} does not support query enrichment: {', '.join(techniques)}"
        )


class StrategyMismatchError(StrategyError):
    def __init__(self, *, expected: str, received: str) -> None:
        self.expected = expected
        self.received = received
        super().__init__(f"strategy {expected} cannot execute a {received} query")

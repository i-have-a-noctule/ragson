from collections.abc import Mapping, Sequence

from ragson_sdk.strategies.errors import StrategyError


class StrategyParametersMismatchError(StrategyError, TypeError):
    def __init__(self, *, strategy: str, received: str) -> None:
        self.strategy = strategy
        self.received = received
        super().__init__(f"strategy {strategy} cannot run with {received}")


class StrategyRegistriesDisagreeError(StrategyError):
    def __init__(self, *, missing_by_registry: Mapping[str, Sequence[str]]) -> None:
        self.missing_by_registry = missing_by_registry
        missing = "; ".join(
            f"{registry} miss {', '.join(strategies)}"
            for registry, strategies in missing_by_registry.items()
        )
        super().__init__(f"strategy registries disagree: {missing}")

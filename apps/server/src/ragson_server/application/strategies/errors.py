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


class RescoreNotSelectableError(StrategyError):
    def __init__(self, *, store: str, index_id: str, contender_name: str | None) -> None:
        self.store = store
        self.index_id = index_id
        subject = f"{contender_name} turns" if contender_name else "the request turns"
        super().__init__(
            f"{subject} the rescore off, but {store} always rescores the quantized index "
            f"{index_id}; leave the rescore on"
        )


class ScopeNotFilterableError(StrategyError):
    def __init__(self, *, index_id: str, scoped_field: str, contender_name: str | None) -> None:
        self.index_id = index_id
        self.scoped_field = scoped_field
        subject = f"{contender_name} limits" if contender_name else "the request limits"
        super().__init__(
            f"{subject} its scope by {scoped_field}, but the index {index_id} was built before "
            "it could filter by them; build the index again or clear that part of the scope"
        )

from rag_sdk.strategies.errors import StrategyError


class StrategyParametersMismatchError(StrategyError, TypeError):
    def __init__(self, *, strategy: str, received: str) -> None:
        self.strategy = strategy
        self.received = received
        super().__init__(f"strategy {strategy} cannot run with {received}")

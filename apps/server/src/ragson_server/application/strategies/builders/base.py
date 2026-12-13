from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import ClassVar

from ragson_sdk.strategies.base import RAGStrategy
from ragson_sdk.strategies.schemas import RAGQuery, StrategyName, StrategyParameters
from ragson_server.application.strategies.builders.parts import StrategyParts
from ragson_server.application.strategies.errors import StrategyParametersMismatchError


@dataclass(frozen=True, slots=True)
class StrategyBuildContext:
    query: RAGQuery
    parts: StrategyParts


def strategy_parameters[P: StrategyParameters](query: RAGQuery, parameters_model: type[P]) -> P:
    parameters = query.parameters.parameters_of(query.strategy)
    if not isinstance(parameters, parameters_model):
        raise StrategyParametersMismatchError(
            strategy=query.strategy, received=type(parameters).__name__
        )
    return parameters


class StrategyBuilder(ABC):
    strategy: ClassVar[StrategyName]

    @abstractmethod
    async def build(self, context: StrategyBuildContext) -> RAGStrategy: ...

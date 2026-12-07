from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import ClassVar

from rag_sdk.strategies.base import RAGStrategy
from rag_sdk.strategies.schemas import RAGQuery, StrategyName, StrategyParameters
from rag_server.application.strategies.builders.parts import StrategyParts
from rag_server.application.strategies.errors import StrategyParametersMismatchError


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
    def build(self, context: StrategyBuildContext) -> RAGStrategy: ...

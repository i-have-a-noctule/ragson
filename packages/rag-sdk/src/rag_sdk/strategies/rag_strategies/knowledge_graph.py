from rag_sdk.strategies.base import RetrieveAndAnswerStrategy
from rag_sdk.strategies.schemas import StrategyRequirement


class KnowledgeGraphRAGStrategy(RetrieveAndAnswerStrategy):
    name = "knowledge_graph"
    requirements = frozenset({StrategyRequirement.GRAPH_STORE})

from ragson_sdk.strategies.base import RetrieveAndAnswerStrategy
from ragson_sdk.strategies.pipeline import ANSWER, SELECT, VECTOR


class SimpleRAGStrategy(RetrieveAndAnswerStrategy):
    name = "simple"
    label = "Simple"
    short_label = "Simple"
    description = "Semantic vector search, then one answer call."
    pipeline = ((VECTOR,), (SELECT,), (ANSWER,))

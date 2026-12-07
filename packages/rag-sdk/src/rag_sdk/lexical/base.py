from abc import ABC, abstractmethod
from collections.abc import Sequence
from typing import ClassVar, final

from rag_sdk.core.component import Component
from rag_sdk.lexical.schemas import BM25Config, LexicalScorerName
from rag_sdk.tracing.base import TracingRuntime


class ScoredCorpus(ABC):
    """A tokenized corpus that scores a tokenized query, one score per document."""

    @abstractmethod
    def scores(self, query_tokens: Sequence[str]) -> list[float]: ...


class LexicalScorer(Component):
    family: ClassVar[str] = "lexical"
    name: ClassVar[LexicalScorerName]

    def __init__(self, *, config: BM25Config, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._config = config

    @property
    def config(self) -> BM25Config:
        return self._config

    @final
    def index(self, tokenized_corpus: Sequence[Sequence[str]]) -> ScoredCorpus:
        return self._index(tokenized_corpus)

    @abstractmethod
    def _index(self, tokenized_corpus: Sequence[Sequence[str]]) -> ScoredCorpus: ...

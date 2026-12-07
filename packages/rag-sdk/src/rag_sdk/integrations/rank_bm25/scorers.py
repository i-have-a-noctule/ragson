# pyright: reportMissingTypeStubs=false, reportUnknownMemberType=false, reportUnknownArgumentType=false, reportUnknownVariableType=false
from collections.abc import Mapping, Sequence
from typing import ClassVar, override

from rank_bm25 import BM25, BM25Okapi, BM25Plus

from rag_sdk.lexical.base import LexicalScorer, ScoredCorpus
from rag_sdk.lexical.schemas import LexicalScorerName


class RankBM25Corpus(ScoredCorpus):
    def __init__(self, *, scorer: BM25) -> None:
        self._scorer = scorer

    @override
    def scores(self, query_tokens: Sequence[str]) -> list[float]:
        return [float(score) for score in self._scorer.get_scores(list(query_tokens))]


class BM25OkapiScorer(LexicalScorer):
    name: ClassVar[LexicalScorerName] = LexicalScorerName.BM25_OKAPI

    @override
    def _index(self, tokenized_corpus: Sequence[Sequence[str]]) -> ScoredCorpus:
        return RankBM25Corpus(
            scorer=BM25Okapi(
                [list(document) for document in tokenized_corpus],
                k1=self.config.term_frequency_saturation,
                b=self.config.length_normalization,
            )
        )


class BM25PlusScorer(LexicalScorer):
    name: ClassVar[LexicalScorerName] = LexicalScorerName.BM25_PLUS

    @override
    def _index(self, tokenized_corpus: Sequence[Sequence[str]]) -> ScoredCorpus:
        return RankBM25Corpus(
            scorer=BM25Plus(
                [list(document) for document in tokenized_corpus],
                k1=self.config.term_frequency_saturation,
                b=self.config.length_normalization,
            )
        )


RANK_BM25_SCORERS: Mapping[LexicalScorerName, type[LexicalScorer]] = {
    scorer_class.name: scorer_class for scorer_class in (BM25OkapiScorer, BM25PlusScorer)
}

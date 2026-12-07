from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass
from threading import Lock

from rag_sdk.chunks.schemas import Chunk
from rag_sdk.lexical.base import LexicalScorer, ScoredCorpus
from rag_sdk.lexical.schemas import TextLanguage
from rag_sdk.lexical.tokenization import tokenize
from rag_sdk.retrieval.schemas import DEFAULT_LEXICAL_INDEX_CACHE_ENTRIES, LexicalIndexKey


@dataclass(frozen=True, slots=True)
class LexicalIndex:
    corpus: ScoredCorpus
    chunks: tuple[Chunk, ...]

    @classmethod
    def for_chunks(
        cls, chunks: tuple[Chunk, ...], *, scorer: LexicalScorer, language: TextLanguage
    ) -> "LexicalIndex":
        tokenized_corpus = [tokenize(chunk.text, language) for chunk in chunks]
        return cls(corpus=scorer.index(tokenized_corpus), chunks=chunks)

    def scores(self, tokenized_query: list[str]) -> list[float]:
        return self.corpus.scores(tokenized_query)


class LexicalIndexCache:
    def __init__(self, *, maximum_entries: int = DEFAULT_LEXICAL_INDEX_CACHE_ENTRIES) -> None:
        self._maximum_entries = maximum_entries
        self._indexes: OrderedDict[LexicalIndexKey, LexicalIndex] = OrderedDict()
        self._lock = Lock()

    def get_or_build(
        self, key: LexicalIndexKey, build: Callable[[], LexicalIndex | None]
    ) -> LexicalIndex | None:
        with self._lock:
            cached_index = self._indexes.get(key)
            if cached_index is not None:
                self._indexes.move_to_end(key)
                return cached_index
        built_index = build()
        if built_index is None:
            return None
        with self._lock:
            self._indexes[key] = built_index
            self._indexes.move_to_end(key)
            while len(self._indexes) > self._maximum_entries:
                self._indexes.popitem(last=False)
        return built_index

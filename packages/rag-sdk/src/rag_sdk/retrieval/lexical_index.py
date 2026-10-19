# pyright: reportMissingTypeStubs=false, reportUnknownMemberType=false, reportUnknownArgumentType=false, reportUnknownVariableType=false
import re
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass
from threading import Lock

from rank_bm25 import BM25Okapi

from rag_sdk.chunks.schemas import Chunk
from rag_sdk.retrieval.schemas import (
    DEFAULT_LEXICAL_INDEX_CACHE_ENTRIES,
    BM25Config,
    LexicalIndexKey,
)
from rag_sdk.retrieval.stopwords import ENGLISH_STOPWORDS

TOKEN_PATTERN = re.compile(r"\w+", re.UNICODE)


def tokenize(text: str) -> list[str]:
    return [
        token for token in TOKEN_PATTERN.findall(text.lower()) if token not in ENGLISH_STOPWORDS
    ]


@dataclass(frozen=True, slots=True)
class LexicalIndex:
    scorer: BM25Okapi
    chunks: tuple[Chunk, ...]

    @classmethod
    def for_chunks(cls, chunks: tuple[Chunk, ...], config: BM25Config) -> "LexicalIndex":
        return cls(
            scorer=BM25Okapi(
                [tokenize(chunk.text) for chunk in chunks],
                k1=config.term_frequency_saturation,
                b=config.length_normalization,
            ),
            chunks=chunks,
        )

    def scores(self, tokenized_query: list[str]) -> list[float]:
        return [float(score) for score in self.scorer.get_scores(tokenized_query)]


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

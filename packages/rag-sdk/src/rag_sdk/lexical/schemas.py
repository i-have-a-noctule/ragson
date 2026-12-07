from enum import StrEnum

from pydantic import Field

from rag_sdk.core.schemas import FrozenModel

DEFAULT_BM25_TERM_FREQUENCY_SATURATION = 1.2
DEFAULT_BM25_LENGTH_NORMALIZATION = 0.75


class LexicalScorerName(StrEnum):
    BM25_OKAPI = "bm25_okapi"
    BM25_PLUS = "bm25_plus"


class TextLanguage(StrEnum):
    ENGLISH = "english"
    SPANISH = "spanish"
    NONE = "none"


class BM25Config(FrozenModel):
    term_frequency_saturation: float = Field(default=DEFAULT_BM25_TERM_FREQUENCY_SATURATION, ge=0)
    length_normalization: float = Field(default=DEFAULT_BM25_LENGTH_NORMALIZATION, ge=0, le=1)

import re
from collections.abc import Mapping

from rag_sdk.lexical.schemas import TextLanguage
from rag_sdk.lexical.stopwords import ENGLISH_STOPWORDS, SPANISH_STOPWORDS

TOKEN_PATTERN = re.compile(r"\w+", re.UNICODE)

STOPWORDS_BY_LANGUAGE: Mapping[TextLanguage, frozenset[str]] = {
    TextLanguage.ENGLISH: ENGLISH_STOPWORDS,
    TextLanguage.SPANISH: SPANISH_STOPWORDS,
    TextLanguage.NONE: frozenset(),
}


def tokenize(text: str, language: TextLanguage = TextLanguage.ENGLISH) -> list[str]:
    stopwords = STOPWORDS_BY_LANGUAGE[language]
    return [token for token in TOKEN_PATTERN.findall(text.lower()) if token not in stopwords]

import re

from rag_sdk.lexical.stopwords import ENGLISH_STOPWORDS

TOKEN_PATTERN = re.compile(r"\w+", re.UNICODE)


def tokenize(text: str) -> list[str]:
    return [
        token for token in TOKEN_PATTERN.findall(text.lower()) if token not in ENGLISH_STOPWORDS
    ]

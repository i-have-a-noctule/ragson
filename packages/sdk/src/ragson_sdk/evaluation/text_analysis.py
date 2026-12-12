import re
from collections.abc import Sequence
from typing import Literal

from ragson_sdk.evaluation.schemas import FlaggedSpan
from ragson_sdk.lexical.stopwords import ENGLISH_STOPWORDS, SPANISH_STOPWORDS
from ragson_sdk.lexical.tokenization import TOKEN_PATTERN

Language = Literal["en", "es"]

CITATION_PATTERN = re.compile(r"\[([^\[\]]+?\.md)\]")
LIST_MARKER_PATTERN = re.compile(r"^\s*\d+[.)]\s+", re.MULTILINE)
SENTENCE_BOUNDARY_PATTERN = re.compile(r"(?<=[.!?])\s+|\n+")
CODE_SPAN_PATTERN = re.compile(r"`([^`]+)`")
TIME_PATTERN = re.compile(r"\b\d{1,2}:\d{2}\b")
IDENTIFIER_PATTERN = re.compile(r"\b(?=[\w.-]*\d)[A-Za-z0-9]+(?:[.-][A-Za-z0-9]+)+\b")
NUMBER_PATTERN = re.compile(r"\d+(?:[.,]\d+)*")
THOUSANDS_SEPARATED_PATTERN = re.compile(r"\d{1,3}(?:[.,]\d{3})+")
PROPER_NAME_PATTERN = re.compile(r"\b[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+)*")
SENTENCE_START_PATTERN = re.compile(r"(?:^|[.!?:]\s+|\n\s*)$")

STOPWORDS = ENGLISH_STOPWORDS | SPANISH_STOPWORDS
MINIMUM_LANGUAGE_STOPWORD_HITS = 2

CONTRACTED_NEGATION_PATTERN = re.compile(r"n['\u2019]t\b")
REFUSAL_PHRASES = (
    "insufficient",
    "not enough information",
    "no information",
    "cannot answer",
    "unable to answer",
    "not answer",
    "not contain",
    "not mention",
    "not specify",
    "not specified",
    "not say",
    "not state",
    "not include",
    "not covered",
    "not find",
    "insuficiente",
    "no hay información",
    "no contiene",
    "no menciona",
    "no especifica",
    "no se especifica",
    "no indica",
    "no dice",
    "no está cubierto",
    "no encontré",
    "no puedo responder",
)


def strip_citations(text: str) -> str:
    return CITATION_PATTERN.sub(" ", text)


def extract_cited_paths(text: str) -> list[str]:
    return list(dict.fromkeys(path.strip() for path in CITATION_PATTERN.findall(text)))


def word_tokens(text: str) -> list[str]:
    return TOKEN_PATTERN.findall(text.lower())


def content_tokens(text: str) -> list[str]:
    return [token for token in TOKEN_PATTERN.findall(text.lower()) if token not in STOPWORDS]


def detect_language(text: str) -> Language | None:
    words = TOKEN_PATTERN.findall(text.lower())
    english_hits = sum(
        word in ENGLISH_STOPWORDS and word not in SPANISH_STOPWORDS for word in words
    )
    spanish_hits = sum(
        word in SPANISH_STOPWORDS and word not in ENGLISH_STOPWORDS for word in words
    )
    if max(english_hits, spanish_hits) < MINIMUM_LANGUAGE_STOPWORD_HITS:
        return None
    return "en" if english_hits >= spanish_hits else "es"


def split_sentences(text: str) -> list[str]:
    return [
        sentence.strip() for sentence in SENTENCE_BOUNDARY_PATTERN.split(text) if sentence.strip()
    ]


def is_refusal(answer: str) -> bool:
    normalized_answer = CONTRACTED_NEGATION_PATTERN.sub(" not", answer.lower())
    return any(phrase in normalized_answer for phrase in REFUSAL_PHRASES)


def normalize_number(raw_number: str) -> str:
    is_thousands_separated = THOUSANDS_SEPARATED_PATTERN.fullmatch(raw_number) is not None
    if is_thousands_separated:
        return re.sub(r"[.,]", "", raw_number)
    return raw_number.replace(",", ".")


def extract_figures(text: str) -> set[str]:
    without_citations = LIST_MARKER_PATTERN.sub("", strip_citations(text))
    code_spans = {span.strip().lower() for span in CODE_SPAN_PATTERN.findall(without_citations)}
    without_code = CODE_SPAN_PATTERN.sub(" ", without_citations)
    times = set(TIME_PATTERN.findall(without_code))
    without_times = TIME_PATTERN.sub(" ", without_code)
    identifiers = {identifier.lower() for identifier in IDENTIFIER_PATTERN.findall(without_times)}
    without_identifiers = IDENTIFIER_PATTERN.sub(" ", without_times)
    numbers = {normalize_number(number) for number in NUMBER_PATTERN.findall(without_identifiers)}
    return code_spans | times | identifiers | numbers


def extract_proper_names(text: str) -> set[str]:
    without_citations = strip_citations(text)
    proper_names: set[str] = set()
    for match in PROPER_NAME_PATTERN.finditer(without_citations):
        preceding_text = without_citations[: match.start()]
        is_at_sentence_start = SENTENCE_START_PATTERN.search(preceding_text) is not None
        if is_at_sentence_start:
            continue
        proper_names.add(match.group(0))
    return proper_names


def hallucinated_character_fraction(answer: str, flagged_spans: Sequence[FlaggedSpan]) -> float:
    if not answer:
        return 0.0
    flagged_characters = sum(span.end - span.start for span in flagged_spans)
    return min(1.0, flagged_characters / len(answer))

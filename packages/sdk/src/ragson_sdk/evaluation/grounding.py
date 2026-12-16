from collections.abc import Sequence

from ragson_sdk.answering.citations import extract_cited_paths, strip_citations
from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.evaluation.text_analysis import (
    content_tokens,
    detect_language,
    extract_figures,
    extract_proper_names,
    split_sentences,
)

MINIMUM_SENTENCE_CONTENT_TOKENS = 3


def context_text(chunks: Sequence[RetrievedChunk]) -> str:
    return "\n".join(chunk.text for chunk in chunks)


def unsupported_figures(answer: str, question: str, chunks: Sequence[RetrievedChunk]) -> list[str]:
    supporting_text = f"{question}\n{context_text(chunks)}"
    lowered_supporting_text = supporting_text.lower()
    missing_figures = extract_figures(answer) - extract_figures(supporting_text)
    missing_names = {
        name for name in extract_proper_names(answer) if name.lower() not in lowered_supporting_text
    }
    return sorted(missing_figures | missing_names)


def sentence_support(answer: str, chunks: Sequence[RetrievedChunk]) -> float | None:
    supporting_text = context_text(chunks)
    answer_without_citations = strip_citations(answer)
    answer_language = detect_language(answer_without_citations)
    context_language = detect_language(supporting_text)
    is_cross_language = (
        answer_language is not None
        and context_language is not None
        and answer_language != context_language
    )
    if is_cross_language:
        return None
    context_vocabulary = set(content_tokens(supporting_text))
    sentence_scores: list[float] = []
    for sentence in split_sentences(answer_without_citations):
        sentence_tokens = content_tokens(sentence)
        if len(sentence_tokens) < MINIMUM_SENTENCE_CONTENT_TOKENS:
            continue
        supported_count = sum(token in context_vocabulary for token in sentence_tokens)
        sentence_scores.append(supported_count / len(sentence_tokens))
    if not sentence_scores:
        return None
    return sum(sentence_scores) / len(sentence_scores)


def citations_outside_context(answer: str, chunks: Sequence[RetrievedChunk]) -> int:
    retrieved_paths = {chunk.concept_path for chunk in chunks}
    return sum(path not in retrieved_paths for path in extract_cited_paths(answer))

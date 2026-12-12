import math
import re
from collections.abc import Sequence

SENTENCE_BOUNDARY_PATTERN = re.compile(r"(?<=[.!?])\s+|\n\s*\n")
HEADING_LINE_PATTERN = re.compile(r"^(?P<hashes>#{1,6})\s+(?P<heading_text>.+)$", re.MULTILINE)
HEADING_PATH_SEPARATOR = " > "
SENTENCE_JOINER = " "
RecursiveSeparator = tuple[re.Pattern[str], str]
RECURSIVE_SEPARATORS: tuple[RecursiveSeparator, ...] = (
    (re.compile(r"\n\n"), "\n\n"),
    (re.compile(r"\n"), "\n"),
    (re.compile(r"(?<=[.!?]) "), " "),
    (re.compile(r" "), " "),
)
PERCENT = 100


def sliding_window_starts(total_length: int, window_size: int, overlap: int) -> list[int]:
    stride = window_size - overlap
    return [
        start
        for start in range(0, max(total_length, 1), stride)
        if start == 0 or start + overlap < total_length
    ]


def split_sentences(text: str) -> list[str]:
    return [
        sentence.strip() for sentence in SENTENCE_BOUNDARY_PATTERN.split(text) if sentence.strip()
    ]


def merge_pieces(pieces: Sequence[str], separator: str, chunk_size: int, overlap: int) -> list[str]:
    merged: list[str] = []
    window: list[str] = []
    for piece in pieces:
        would_overflow = bool(window) and len(separator.join([*window, piece])) > chunk_size
        if would_overflow:
            merged.append(separator.join(window))
            while window and (
                len(separator.join(window)) > overlap
                or len(separator.join([*window, piece])) > chunk_size
            ):
                window.pop(0)
        window.append(piece)
    if window:
        merged.append(separator.join(window))
    return merged


def split_recursively(
    text: str,
    separators: tuple[RecursiveSeparator, ...],
    chunk_size: int,
    overlap: int,
) -> list[str]:
    separator_index = next(
        (index for index, (pattern, _) in enumerate(separators) if pattern.search(text)),
        len(separators),
    )
    splits_into_characters = separator_index == len(separators)
    if splits_into_characters:
        return merge_pieces(list(text), "", chunk_size, overlap)
    pattern, joiner = separators[separator_index]
    finer_separators = separators[separator_index + 1 :]
    pieces = pattern.split(text)

    chunks: list[str] = []
    fitting_pieces: list[str] = []
    for piece in pieces:
        if len(piece) <= chunk_size:
            fitting_pieces.append(piece)
            continue
        if fitting_pieces:
            chunks.extend(merge_pieces(fitting_pieces, joiner, chunk_size, overlap))
            fitting_pieces = []
        chunks.extend(split_recursively(piece, finer_separators, chunk_size, overlap))
    if fitting_pieces:
        chunks.extend(merge_pieces(fitting_pieces, joiner, chunk_size, overlap))
    return chunks


def cosine_distance(first: Sequence[float], second: Sequence[float]) -> float:
    dot_product = sum(left * right for left, right in zip(first, second, strict=True))
    norms = math.sqrt(sum(left * left for left in first)) * math.sqrt(
        sum(right * right for right in second)
    )
    return 1.0 - dot_product / norms if norms else 1.0


def percentile(values: Sequence[float], percentile_rank: int) -> float:
    ordered = sorted(values)
    position = (len(ordered) - 1) * percentile_rank / PERCENT
    lower_index = math.floor(position)
    upper_index = math.ceil(position)
    fraction = position - lower_index
    return ordered[lower_index] + (ordered[upper_index] - ordered[lower_index]) * fraction

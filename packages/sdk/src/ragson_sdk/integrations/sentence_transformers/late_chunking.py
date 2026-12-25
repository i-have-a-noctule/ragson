# pyright: reportUnknownMemberType=false
from collections.abc import Iterator, Sequence
from typing import TYPE_CHECKING

from pydantic import TypeAdapter

from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.embeddings.errors import EmbeddingRequestError
from ragson_sdk.embeddings.schemas import EmbeddingVector

if TYPE_CHECKING:
    import torch
    from sentence_transformers import SentenceTransformer

PASSAGE_SEPARATOR = "\n\n"
SEPARATOR_TOKEN_ALLOWANCE = 2

token_offsets_adapter = TypeAdapter(list[tuple[int, int]])
token_ids_adapter = TypeAdapter(list[int])
embedding_vector_adapter = TypeAdapter(EmbeddingVector)


class CharacterSpan(FrozenModel):
    start: int
    end: int


def passage_windows(
    model: "SentenceTransformer", passages: Sequence[str], prefix: str
) -> list[tuple[str, ...]]:
    """Consecutive passages that fit the model at once; a longer passage is alone in its window."""
    token_budget = _maximum_tokens(model) - _token_count(model, prefix, with_special_tokens=True)
    windows: list[tuple[str, ...]] = []
    window: list[str] = []
    used_tokens = 0
    for passage in passages:
        passage_tokens = _token_count(model, passage) + SEPARATOR_TOKEN_ALLOWANCE
        if window and used_tokens + passage_tokens > token_budget:
            windows.append(tuple(window))
            window, used_tokens = [], 0
        window.append(passage)
        used_tokens += passage_tokens
    if window:
        windows.append(tuple(window))
    return windows


def pooled_passage_vectors(
    model: "SentenceTransformer", window: Sequence[str], prefix: str
) -> tuple[EmbeddingVector, ...]:
    """The normalized mean of the token vectors of each passage, read in one window."""
    window_text = f"{prefix}{PASSAGE_SEPARATOR.join(window)}"
    token_vectors = model.encode(
        window_text, output_value="token_embeddings", convert_to_numpy=False
    )
    token_spans = _token_spans(model, window_text)
    # A silent shift between tokens and vectors would give wrong passages with no error.
    if len(token_spans) != len(token_vectors):
        raise EmbeddingRequestError(
            f"the tokenizer gave {len(token_spans)} tokens for {len(token_vectors)} token vectors"
        )
    return tuple(
        _pooled(token_vectors, _positions_inside(token_spans, passage_span))
        for passage_span in _passage_spans(window, prefix)
    )


def _pooled(token_vectors: "torch.Tensor", positions: list[int]) -> EmbeddingVector:
    import torch  # noqa: PLC0415

    if not positions:
        raise EmbeddingRequestError("a passage has no token of its own in the document window")
    mean_vector = token_vectors[positions].float().mean(dim=0)
    normalized = torch.nn.functional.normalize(mean_vector, dim=0)
    return embedding_vector_adapter.validate_python(normalized.tolist())


def _passage_spans(window: Sequence[str], prefix: str) -> Iterator[CharacterSpan]:
    start = len(prefix)
    for passage in window:
        yield CharacterSpan(start=start, end=start + len(passage))
        start += len(passage) + len(PASSAGE_SEPARATOR)


def _positions_inside(token_spans: Sequence[CharacterSpan], passage: CharacterSpan) -> list[int]:
    return [
        position
        for position, token in enumerate(token_spans)
        if token.start < passage.end and token.end > passage.start
    ]


def _token_spans(model: "SentenceTransformer", text: str) -> list[CharacterSpan]:
    encoding = model.tokenizer(
        text, return_offsets_mapping=True, truncation=True, max_length=_maximum_tokens(model)
    )
    offsets = token_offsets_adapter.validate_python(encoding["offset_mapping"])
    return [CharacterSpan(start=start, end=end) for start, end in offsets]


def _token_count(
    model: "SentenceTransformer", text: str, *, with_special_tokens: bool = False
) -> int:
    encoding = model.tokenizer(text, add_special_tokens=with_special_tokens, verbose=False)
    return len(token_ids_adapter.validate_python(encoding["input_ids"]))


def _maximum_tokens(model: "SentenceTransformer") -> int:
    maximum_tokens = model.max_seq_length
    if maximum_tokens is None:
        raise EmbeddingRequestError("the local embedding model has no token limit")
    return maximum_tokens

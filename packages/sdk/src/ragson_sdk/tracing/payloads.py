from collections.abc import Sequence

from pydantic import JsonValue

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.schemas import JsonObject, ModelUsage
from ragson_sdk.language_models.schemas import ChatMessage, CompletionResult, ToolCall
from ragson_sdk.retrieval.schemas import RetrievalResult
from ragson_sdk.tracing.schemas import ObservationUsage

TEXT_CLIP_CHARACTERS = 4000
CANDIDATE_TEXT_CLIP_CHARACTERS = 400
EMBED_TEXT_CLIP_CHARACTERS = 1200
MAXIMUM_CHUNK_PAYLOAD_ITEMS = 64
MAXIMUM_EMBED_TEXT_ITEMS = 32
SCORE_DECIMAL_PLACES = 4


def clip_text(text: str | None, limit: int = TEXT_CLIP_CHARACTERS) -> str:
    if text is None:
        return ""
    return text if len(text) <= limit else f"{text[:limit]}…[clipped {len(text) - limit} chars]"


def clip_texts(
    texts: Sequence[str],
    *,
    limit: int = EMBED_TEXT_CLIP_CHARACTERS,
    maximum_items: int = MAXIMUM_EMBED_TEXT_ITEMS,
) -> list[JsonValue]:
    return [clip_text(text, limit) for text in texts[:maximum_items]]


def _tool_calls_payload(tool_calls: Sequence[ToolCall]) -> list[JsonValue]:
    return [call.model_dump(mode="json") for call in tool_calls]


def messages_payload(messages: Sequence[ChatMessage]) -> list[JsonValue]:
    """An image is named by its type and size: its bytes would fill the trace."""
    return [
        {
            **message.model_dump(mode="json", exclude_defaults=True, exclude={"images"}),
            **({"images": _images_payload(message)} if message.images else {}),
        }
        for message in messages
    ]


def _images_payload(message: ChatMessage) -> list[JsonValue]:
    return [{"media_type": image.media_type, "bytes": len(image.data)} for image in message.images]


def completion_payload(result: CompletionResult) -> JsonObject:
    return {
        "content": result.content,
        "tool_calls": _tool_calls_payload(result.tool_calls),
        "finish_reason": result.finish_reason,
    }


def observation_usage(usage: ModelUsage) -> ObservationUsage:
    return ObservationUsage(
        prompt_tokens=usage.prompt_tokens,
        completion_tokens=usage.completion_tokens,
        cost_usd=usage.cost_usd,
    )


def chunks_payload(
    chunks: Sequence[RetrievedChunk], *, text_limit: int = TEXT_CLIP_CHARACTERS
) -> list[JsonValue]:
    return [
        {
            **chunk.model_dump(mode="json", exclude={"text"}),
            "text": clip_text(chunk.text, text_limit),
        }
        for chunk in chunks[:MAXIMUM_CHUNK_PAYLOAD_ITEMS]
    ]


def candidates_payload(chunks: Sequence[RetrievedChunk]) -> list[JsonValue]:
    return chunks_payload(chunks, text_limit=CANDIDATE_TEXT_CLIP_CHARACTERS)


def score_stats(scores: Sequence[float]) -> JsonObject:
    if not scores:
        return {"count": 0}
    return {
        "count": len(scores),
        "min": round(min(scores), SCORE_DECIMAL_PLACES),
        "max": round(max(scores), SCORE_DECIMAL_PLACES),
        "mean": round(sum(scores) / len(scores), SCORE_DECIMAL_PLACES),
    }


def chunk_score_stats(chunks: Sequence[RetrievedChunk]) -> JsonObject:
    return score_stats([chunk.score for chunk in chunks])


def retrieval_payload(result: RetrievalResult) -> JsonObject:
    return {
        "retrieved": len(result.chunks),
        "candidates": len(result.candidates),
        "chunks": chunks_payload(result.chunks),
        "score_stats": chunk_score_stats(result.chunks),
    }

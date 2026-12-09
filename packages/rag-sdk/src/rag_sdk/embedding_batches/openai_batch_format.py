import math
from collections.abc import Iterable, Mapping
from http import HTTPStatus
from operator import attrgetter

from pydantic import BaseModel, ConfigDict

from rag_sdk.core.batching import batched
from rag_sdk.core.schemas import JsonObject
from rag_sdk.embedding_batches.schemas import (
    EmbeddingBatchHandle,
    EmbeddingBatchItem,
    EmbeddingBatchState,
)
from rag_sdk.embeddings.schemas import EmbeddingVector

EMBEDDINGS_ENDPOINT = "/v1/embeddings"
COMPLETION_WINDOW = "24h"

STATE_BY_PROVIDER_STATUS: Mapping[str, EmbeddingBatchState] = {
    "validating": "in_progress",
    "in_progress": "in_progress",
    "finalizing": "in_progress",
    "cancelling": "in_progress",
    "completed": "completed",
    "failed": "failed",
    "expired": "expired",
    "cancelled": "cancelled",
}


class _ResultModel(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")


class ResultEmbedding(_ResultModel):
    index: int
    embedding: EmbeddingVector


class ResultUsage(_ResultModel):
    prompt_tokens: int = 0


class ResultBody(_ResultModel):
    data: tuple[ResultEmbedding, ...] = ()
    usage: ResultUsage | None = None


class ResultResponse(_ResultModel):
    status_code: int
    body: ResultBody | None = None


class ResultRow(_ResultModel):
    custom_id: str
    response: ResultResponse | None = None


class ReadRows(_ResultModel):
    vectors: dict[str, EmbeddingVector]
    failed_item_ids: tuple[str, ...]
    prompt_tokens: int


def provider_state(provider_status: str) -> EmbeddingBatchState:
    return STATE_BY_PROVIDER_STATUS.get(provider_status, "failed")


def request_bodies(
    items: tuple[EmbeddingBatchItem, ...], *, model: str, items_per_request: int
) -> list[tuple[str, JsonObject]]:
    return [
        (str(request_index), {"model": model, "input": [item.text for item in request_items]})
        for request_index, request_items in enumerate(batched(items, items_per_request))
    ]


def _request_index(custom_id: str, request_count: int) -> int | None:
    if not custom_id.isdigit():
        return None
    request_index = int(custom_id)
    return request_index if request_index < request_count else None


def _request_count(handle: EmbeddingBatchHandle) -> int:
    return math.ceil(len(handle.item_ids) / handle.items_per_request)


def read_rows(handle: EmbeddingBatchHandle, rows: Iterable[ResultRow]) -> ReadRows:
    request_count = _request_count(handle)
    vectors: dict[str, EmbeddingVector] = {}
    prompt_tokens = 0
    for row in rows:
        request_index = _request_index(row.custom_id, request_count)
        response = row.response
        if request_index is None or response is None or response.body is None:
            continue
        item_ids = handle.item_ids_of_request(request_index)
        embeddings = sorted(response.body.data, key=attrgetter("index"))
        answers_every_item = [embedding.index for embedding in embeddings] == list(
            range(len(item_ids))
        )
        if response.status_code != HTTPStatus.OK or not answers_every_item:
            continue
        for item_id, embedding in zip(item_ids, embeddings, strict=True):
            vectors[item_id] = embedding.embedding
        prompt_tokens += response.body.usage.prompt_tokens if response.body.usage else 0
    failed_item_ids = tuple(item_id for item_id in handle.item_ids if item_id not in vectors)
    return ReadRows(vectors=vectors, failed_item_ids=failed_item_ids, prompt_tokens=prompt_tokens)

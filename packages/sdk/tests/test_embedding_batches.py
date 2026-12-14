import pytest

from ragson_sdk.embedding_batches.errors import (
    EmbeddingBatchRejectedError,
    EmbeddingBatchTooLargeError,
)
from ragson_sdk.embedding_batches.schemas import (
    EmbeddingBatchHandle,
    EmbeddingBatchItem,
    EmbeddingBatchSubmission,
)
from ragson_sdk.embeddings.errors import EmbeddingDimensionsMismatchError
from ragson_sdk.testing.embedding_batches import FakeEmbeddingBatchClient
from ragson_sdk.testing.embeddings import deterministic_vector


def submission(*texts: str) -> EmbeddingBatchSubmission:
    return EmbeddingBatchSubmission(
        items=tuple(
            EmbeddingBatchItem(item_id=f"chunk-{position}", text=text)
            for position, text in enumerate(texts)
        )
    )


async def read_all(batch_client, batch_handle) -> tuple[dict[str, tuple[float, ...]], int]:
    pages = [page async for page in batch_client.outcome_pages(batch_handle)]
    vectors = {item_id: vector for page in pages for item_id, vector in page.vectors.items()}
    return vectors, sum(page.prompt_tokens for page in pages)


async def test_a_completed_batch_returns_one_vector_per_item():
    client = FakeEmbeddingBatchClient()
    handle = await client.submit(submission("alpha beta", "gamma delta"))

    status = await client.poll(handle)
    vectors, prompt_tokens = await read_all(client, handle)

    assert status.state == "completed"
    assert status.done == status.total == 2
    assert prompt_tokens == 2
    assert vectors == {
        "chunk-0": deterministic_vector("alpha beta"),
        "chunk-1": deterministic_vector("gamma delta"),
    }


async def test_a_batch_stays_open_until_its_scripted_state_completes():
    client = FakeEmbeddingBatchClient(states=("pending", "in_progress", "completed"))
    handle = await client.submit(submission("alpha beta"))

    states = [(await client.poll(handle)).state for _ in range(4)]

    assert states == ["pending", "in_progress", "completed", "completed"]


async def test_failed_items_are_reported_apart_from_the_vectors():
    client = FakeEmbeddingBatchClient(failed_item_ids=frozenset({"chunk-1"}))
    handle = await client.submit(submission("alpha beta", "gamma delta"))
    await client.poll(handle)

    vectors, _ = await read_all(client, handle)

    assert set(vectors) == {"chunk-0"}


async def test_a_rejected_submit_raises_the_rejection():
    client = FakeEmbeddingBatchClient(rejects_submit=True)

    with pytest.raises(EmbeddingBatchRejectedError):
        await client.submit(submission("alpha beta"))


async def test_a_submission_above_the_client_limit_is_refused():
    client = FakeEmbeddingBatchClient()
    too_many_texts = ["text"] * (client.max_items_per_batch + 1)

    with pytest.raises(EmbeddingBatchTooLargeError):
        await client.submit(submission(*too_many_texts))


async def test_the_handle_survives_a_json_round_trip():
    client = FakeEmbeddingBatchClient()
    handle = await client.submit(submission("alpha beta", "gamma delta"))

    assert EmbeddingBatchHandle.model_validate_json(handle.model_dump_json()) == handle


def test_a_handle_maps_each_request_to_its_items():
    handle = EmbeddingBatchHandle(
        batch_id="batch-1",
        client=FakeEmbeddingBatchClient.name,
        model="model",
        item_ids=("a", "b", "c", "d", "e"),
        items_per_request=2,
    )

    assert handle.item_ids_of_request(0) == ("a", "b")
    assert handle.item_ids_of_request(2) == ("e",)


async def test_an_outcome_with_mixed_dimensions_is_refused(monkeypatch):
    client = FakeEmbeddingBatchClient()
    handle = await client.submit(submission("alpha beta", "gamma delta"))
    await client.poll(handle)
    vectors_of_two_sizes = iter([(1.0, 0.0), (1.0,)])
    monkeypatch.setattr(
        "ragson_sdk.testing.embedding_batches.deterministic_vector",
        lambda text: next(vectors_of_two_sizes),
    )

    with pytest.raises(EmbeddingDimensionsMismatchError):
        await read_all(client, handle)

"""The transport of a Qdrant client.

Catches:
- a compressed answer over plain HTTP, which makes every manifest read wait 40 ms
- a cloud Qdrant that sends every vector uncompressed over the internet
"""

import pytest

from ragson_sdk.integrations.qdrant.vector_store import transport_headers


@pytest.mark.parametrize("url", ["http://qdrant:6333", "http://localhost:6333"])
def test_plain_http_asks_for_uncompressed_responses(url: str) -> None:
    assert transport_headers(url) == {"accept-encoding": "identity"}


def test_https_keeps_the_compression_of_the_client() -> None:
    assert transport_headers("https://cluster.cloud.qdrant.io:6333") == {}

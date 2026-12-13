import pytest

from ragson_sdk.integrations.milvus.vector_store import MilvusVectorStore
from ragson_sdk.vector_stores.errors import VectorStoreOperationError


@pytest.mark.parametrize("url", ["localhost:19530", "foo"])
async def test_a_url_without_a_scheme_is_a_store_error(url):
    with pytest.raises(VectorStoreOperationError, match="connect"):
        MilvusVectorStore(url=url)

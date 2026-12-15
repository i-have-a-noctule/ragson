import pytest
from qdrant_client.models import SearchParams

from ragson_sdk.ingestion.index_options import VectorQuantization
from ragson_sdk.integrations.qdrant.vector_store import QUANTIZATION_CONFIGS, QdrantVectorStore
from ragson_sdk.integrations.qdrant.vector_store import _search_params as qdrant_search_params
from ragson_sdk.testing.vector_stores import FakeVectorStore
from ragson_sdk.vector_stores.errors import QuantizationUnsupportedError
from ragson_sdk.vector_stores.quantization import QUANTIZATION_SUPPORT
from ragson_sdk.vector_stores.schemas import VectorQueryRequest, VectorStoreName

QUANTIZED_FORMATS = (VectorQuantization.INT8, VectorQuantization.BINARY)


def query(quantization: VectorQuantization, *, rescore: bool = True) -> VectorQueryRequest:
    return VectorQueryRequest(
        collection="demo", vector=(1.0, 0.0), top_k=5, quantization=quantization, rescore=rescore
    )


def test_every_store_declares_its_formats_and_float32_needs_no_entry():
    assert set(QUANTIZATION_SUPPORT) == set(VectorStoreName)
    for formats in QUANTIZATION_SUPPORT.values():
        assert VectorQuantization.NONE not in formats


def test_a_store_without_the_format_refuses_it():
    store = FakeVectorStore()

    store.ensure_supports(VectorQuantization.NONE)
    with pytest.raises(QuantizationUnsupportedError, match="binary"):
        store.ensure_supports(VectorQuantization.BINARY)


def test_qdrant_quantizes_every_format_that_it_declares():
    assert set(QdrantVectorStore.quantization_support) == set(QUANTIZATION_CONFIGS)


def test_a_float32_search_in_qdrant_sends_no_search_parameters():
    quantized = qdrant_search_params(query(VectorQuantization.INT8, rescore=False))

    assert qdrant_search_params(query(VectorQuantization.NONE)) is None
    assert isinstance(quantized, SearchParams)
    assert quantized.quantization is not None
    assert quantized.quantization.rescore is False

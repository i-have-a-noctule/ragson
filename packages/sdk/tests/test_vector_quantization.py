import pytest
from qdrant_client.models import SearchParams
from sqlalchemy.dialects import postgresql

from ragson_sdk.ingestion.index_options import VectorQuantization
from ragson_sdk.integrations.elasticsearch.vector_store import ElasticsearchVectorStore
from ragson_sdk.integrations.lancedb.vector_store import QUANTIZED_INDEXES, LanceDbVectorStore
from ragson_sdk.integrations.milvus.vector_store import INDEX_PARAMETERS, MilvusVectorStore
from ragson_sdk.integrations.opensearch.vector_store import OpenSearchVectorStore
from ragson_sdk.integrations.pgvector.vector_store import _binary_candidates
from ragson_sdk.integrations.qdrant.vector_store import QUANTIZATION_CONFIGS, QdrantVectorStore
from ragson_sdk.integrations.qdrant.vector_store import _search_params as qdrant_search_params
from ragson_sdk.integrations.weaviate.vector_store import QUANTIZERS, WeaviateVectorStore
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


async def test_elasticsearch_names_its_vector_type_and_its_rescore():
    store = ElasticsearchVectorStore(url="http://localhost:1")
    types = [
        store._vector_mapping(128, form)["index_options"]["type"] for form in VectorQuantization
    ]
    float32 = store._nearest_body(query(VectorQuantization.NONE), [])
    without_rescore = store._nearest_body(query(VectorQuantization.BINARY, rescore=False), [])
    await store.close()

    assert types == ["hnsw", "int8_hnsw", "bbq_hnsw"]
    assert "rescore_vector" not in float32["knn"]
    assert without_rescore["knn"]["rescore_vector"] == {"oversample": 0}


async def test_opensearch_compresses_only_a_quantized_index():
    store = OpenSearchVectorStore(url="http://localhost:1")
    levels = [
        store._vector_mapping(128, form).get("compression_level") for form in VectorQuantization
    ]
    without_rescore = store._nearest_body(query(VectorQuantization.INT8, rescore=False), [])
    await store.close()

    assert levels == [None, "4x", "32x"]
    assert without_rescore["query"]["knn"]["vector"]["rescore"] is False


def test_every_format_that_a_store_declares_has_its_vendor_settings():
    quantized_by_milvus = {
        form for form, parameters in INDEX_PARAMETERS.items() if parameters.get("refine")
    }

    assert set(LanceDbVectorStore.quantization_support) == set(QUANTIZED_INDEXES)
    assert set(MilvusVectorStore.quantization_support) == quantized_by_milvus
    assert set(WeaviateVectorStore.quantization_support) <= set(QUANTIZERS)


def test_a_float32_collection_in_weaviate_turns_the_default_quantizer_off():
    assert QUANTIZERS[VectorQuantization.NONE] is not None


def test_a_binary_search_in_pgvector_names_its_collection_for_the_partial_index():
    statement = _binary_candidates(query(VectorQuantization.BINARY), [])

    compiled = str(
        statement.compile(dialect=postgresql.dialect(), compile_kwargs={"render_postcompile": True})
    )

    assert "collection = 'demo'" in compiled
    assert "<~>" in compiled

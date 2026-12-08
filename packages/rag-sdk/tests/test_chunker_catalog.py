from rag_sdk.chunking.catalog import CHUNKING_CONFIG_CLASSES, TABLE_CHUNKERS, chunker_catalog
from rag_sdk.chunking.schemas import ChunkerName


def test_every_chunker_lists_its_parameters_with_bounds_and_defaults():
    catalogs = {catalog.chunker: catalog for catalog in chunker_catalog()}

    assert set(catalogs) == set(ChunkerName) - TABLE_CHUNKERS == set(CHUNKING_CONFIG_CLASSES)
    recursive = {spec.name: spec for spec in catalogs[ChunkerName.RECURSIVE].parameters}
    assert list(recursive) == ["chunk_size", "chunk_overlap"]
    assert (recursive["chunk_size"].minimum, recursive["chunk_size"].maximum) == (100, 8000)
    assert recursive["chunk_size"].default == 1000
    assert (recursive["chunk_overlap"].minimum, recursive["chunk_overlap"].maximum) == (0, 7999)
    assert catalogs[ChunkerName.WHOLE_DOC].parameters == []


def test_the_breadcrumb_switch_is_not_a_chunker_parameter():
    for catalog in chunker_catalog():
        assert all(spec.type == "integer" for spec in catalog.parameters)

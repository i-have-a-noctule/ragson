from ragson_sdk.vector_stores.naming import (
    COLLECTION_NAME_MAX_LENGTH,
    CollectionNamer,
    collection_name_for,
    has_store_digest,
    lexical_collection_name_for,
)

LONG_KNOWLEDGE_BASE_ID = "a_knowledge_base_with_a_name_long_enough_to_fill_every_character"


def test_two_vector_stores_give_one_vector_name_and_two_lexical_names():
    qdrant = CollectionNamer(embedding_model_name="model", vector_store_connection_id="qdrant")
    pgvector = CollectionNamer(embedding_model_name="model", vector_store_connection_id="pgvector")

    assert qdrant.collection_for("kb", "recursive") == pgvector.collection_for("kb", "recursive")
    assert qdrant.lexical_collection_for("kb", "recursive") != pgvector.lexical_collection_for(
        "kb", "recursive"
    )


def test_a_lexical_name_of_a_full_length_vector_name_stays_within_the_limit():
    vector_collection = collection_name_for(LONG_KNOWLEDGE_BASE_ID, "model", "recursive")
    assert len(vector_collection) == COLLECTION_NAME_MAX_LENGTH

    lexical_collection = lexical_collection_name_for(vector_collection, "env:qdrant")

    assert len(lexical_collection) <= COLLECTION_NAME_MAX_LENGTH
    assert lexical_collection != vector_collection


def test_only_lexical_names_carry_a_store_digest():
    default_collection = collection_name_for("kb", "model")
    variant_collection = collection_name_for("kb", "model", "recursive")

    assert not has_store_digest(default_collection)
    assert not has_store_digest(variant_collection)
    assert has_store_digest(lexical_collection_name_for(default_collection, "qdrant"))
    assert has_store_digest(lexical_collection_name_for(variant_collection, "qdrant"))


def test_every_index_of_a_long_knowledge_base_gets_its_own_lexical_name_in_one_store():
    namer = CollectionNamer(embedding_model_name="model", vector_store_connection_id="qdrant")
    index_ids = [f"recursive-{chunk_size}-0" for chunk_size in range(100, 2000, 100)]

    lexical_collections = {
        namer.lexical_collection_for(LONG_KNOWLEDGE_BASE_ID, index_id) for index_id in index_ids
    }

    assert len(lexical_collections) == len(index_ids)

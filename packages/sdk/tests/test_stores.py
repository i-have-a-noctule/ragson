from ragson_sdk.chunking.breadcrumbs import BREADCRUMB_SEPARATOR
from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.core.schemas import DEFAULT_INDEX_ID
from ragson_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME
from ragson_sdk.vector_stores.naming import (
    COLLECTION_NAME_MAX_LENGTH,
    COLLECTION_NAME_PREFIX,
    collection_name_for,
    embedding_model_digest,
)
from ragson_sdk.vector_stores.records import chunk_from_record, chunk_to_record


def test_collection_name_applies_prefix_lowercases_and_sanitizes():
    collection = collection_name_for("DemoKB", FAKE_EMBEDDINGS_MODEL_NAME)
    digest = embedding_model_digest(FAKE_EMBEDDINGS_MODEL_NAME)
    assert collection == f"{COLLECTION_NAME_PREFIX}demokb_{digest}"

    sanitized = collection_name_for("demo kb!", FAKE_EMBEDDINGS_MODEL_NAME)
    assert sanitized == f"{COLLECTION_NAME_PREFIX}demo_kb__{digest}"


def test_truncated_names_still_separate_embedding_models():
    long_knowledge_base_id = "a" * 200
    collection = collection_name_for(long_knowledge_base_id, FAKE_EMBEDDINGS_MODEL_NAME)
    other_model_collection = collection_name_for(long_knowledge_base_id, "other-model")

    # The model digest must survive truncation or distinct models would collide.
    assert len(collection) == COLLECTION_NAME_MAX_LENGTH
    assert collection.startswith(COLLECTION_NAME_PREFIX)
    assert collection.endswith(embedding_model_digest(FAKE_EMBEDDINGS_MODEL_NAME))
    assert collection != other_model_collection

    short_id_collection = collection_name_for("demo_kb", "openai/text-embedding-3-small")
    local_collection = collection_name_for("demo_kb", "BAAI/bge-m3")
    assert short_id_collection != local_collection


def test_index_variants_get_their_own_collection_next_to_the_default():
    default_collection = collection_name_for("demo_kb", FAKE_EMBEDDINGS_MODEL_NAME)
    recursive_collection = collection_name_for(
        "demo_kb", FAKE_EMBEDDINGS_MODEL_NAME, "recursive-1000-200"
    )
    semantic_collection = collection_name_for(
        "demo_kb", FAKE_EMBEDDINGS_MODEL_NAME, "semantic-p95-buffer1-max2000"
    )

    assert collection_name_for("demo_kb", FAKE_EMBEDDINGS_MODEL_NAME, DEFAULT_INDEX_ID) == (
        default_collection
    )
    assert recursive_collection.startswith(f"{default_collection}_")
    assert len({default_collection, recursive_collection, semantic_collection}) == 3

    long_variant = collection_name_for("a" * 200, FAKE_EMBEDDINGS_MODEL_NAME, "recursive-1000-200")
    assert len(long_variant) == COLLECTION_NAME_MAX_LENGTH


def test_record_round_trip_keeps_the_breadcrumb():
    chunk = Chunk(
        chunk_id="sales/regional-results.md::0",
        knowledge_base_id="sales",
        concept_path="sales/regional-results.md",
        ordinal=0,
        breadcrumb=f"q3-sales-review.pptx{BREADCRUMB_SEPARATOR}Regional results",
        text=f"q3-sales-review.pptx{BREADCRUMB_SEPARATOR}Regional results\n\nEMEA grew 12 percent.",
        content_hash="hash",
    )
    assert chunk_from_record(chunk_to_record(chunk)) == chunk
    assert chunk_from_record(chunk_to_record(chunk.model_copy(update={"breadcrumb": None}))) == (
        chunk.model_copy(update={"breadcrumb": None})
    )

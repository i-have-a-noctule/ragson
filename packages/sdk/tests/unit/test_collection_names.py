"""The names of the collections that hold the indexes.

Catches:
- two embedding models that share one collection, so one index overwrites the other
- a name that a vector store refuses because it is too long
- a new name for an index that exists, so the user loses it after an upgrade
"""

from hypothesis import given
from hypothesis import strategies as st

from ragson_sdk.vector_stores.naming import CollectionNamer, collection_name_for

LONGEST_NAME = 63
# Two ids share a prefix after 37 characters, and the server refuses the second one.
knowledge_base_ids = st.text("ab_1", min_size=1, max_size=4) | st.text(
    "ab_1", min_size=28, max_size=37
)
model_names = st.text(min_size=1, max_size=40)
index_ids = st.sampled_from(("default", "recursive-1000-200", "whole-doc", "sentence-window-3"))
indexes = st.tuples(model_names, index_ids)


@given(
    knowledge_base_id=knowledge_base_ids,
    stored_indexes=st.lists(indexes, min_size=12, max_size=30, unique=True),
)
def test_each_model_and_index_has_its_own_collection(
    knowledge_base_id: str, stored_indexes: list[tuple[str, str]]
):
    names = {collection_name_for(knowledge_base_id, *index) for index in stored_indexes}

    assert len(names) == len(stored_indexes)


@given(knowledge_base_id=st.text("ab_1", min_size=28, max_size=80), index=indexes)
def test_every_name_fits_in_every_store(knowledge_base_id: str, index: tuple[str, str]):
    model_name, index_id = index
    namer = CollectionNamer(
        embedding_model_name=model_name, vector_store_connection_id="env:qdrant"
    )

    names = (
        namer.collection_for(knowledge_base_id, index_id),
        namer.lexical_collection_for(knowledge_base_id, index_id),
        namer.staging_collection_for(knowledge_base_id, index_id),
        namer.lexical_staging_collection_for(knowledge_base_id, index_id),
    )

    assert max(map(len, names)) <= LONGEST_NAME


def test_a_short_knowledge_base_id_keeps_the_names_it_always_had():
    model = "text-embedding-3-small"

    assert [
        collection_name_for("acme", model),
        collection_name_for("acme", model, "recursive-1000-200"),
        collection_name_for("x" * 28, model, "recursive-1000-200"),
    ] == [
        "knowledge_base_acme_13252c7e49",
        "knowledge_base_acme_13252c7e49_32732846",
        "knowledge_base_xxxxxxxxxxxxxxxxxxxxxxxxxxxx_13252c7e49_32732846",
    ]


def test_a_long_knowledge_base_id_keeps_the_name_of_its_default_index():
    name = collection_name_for("x" * 37, "text-embedding-3-small")

    assert name == "knowledge_base_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx_13252c7e49"

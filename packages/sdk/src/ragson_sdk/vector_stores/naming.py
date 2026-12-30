import re
from hashlib import md5

from ragson_sdk.core.schemas import DEFAULT_INDEX_ID, FrozenModel

COLLECTION_NAME_PREFIX = "knowledge_base_"
COLLECTION_NAME_PATTERN = re.compile(r"[^a-z0-9_]")
COLLECTION_NAME_MAX_LENGTH = 63
EMBEDDING_MODEL_DIGEST_LENGTH = 10
INDEX_DIGEST_LENGTH = 8
INDEX_COLLECTION_BASE_LENGTH = COLLECTION_NAME_MAX_LENGTH - INDEX_DIGEST_LENGTH - 1
STORE_DIGEST_LENGTH = 6
ENTITY_GRAPH_DIGEST_LENGTH = 16
STAGING_MARK = "r"
ENTITY_FACTS_PREFIX = "entity_facts_"
ENTITY_NAMES_PREFIX = "entity_names_"
LEXICAL_COLLECTION_BASE_LENGTH = COLLECTION_NAME_MAX_LENGTH - STORE_DIGEST_LENGTH - 1


class EntityGraphNames(FrozenModel):
    """The graph of one index in the graph store, and its two collections in the vector store."""

    graph_id: str
    facts_collection: str
    names_collection: str


def short_digest(text: str, length: int) -> str:
    return md5(text.encode("utf-8"), usedforsecurity=False).hexdigest()[:length]


def embedding_model_digest(embedding_model_name: str) -> str:
    return short_digest(embedding_model_name, EMBEDDING_MODEL_DIGEST_LENGTH)


def collection_name_prefix_for(knowledge_base_id: str) -> str:
    sanitized = COLLECTION_NAME_PATTERN.sub("_", knowledge_base_id.lower())
    prefix_budget = COLLECTION_NAME_MAX_LENGTH - EMBEDDING_MODEL_DIGEST_LENGTH - 1
    return f"{COLLECTION_NAME_PREFIX}{sanitized}"[:prefix_budget]


def index_collections_prefix_for(default_collection: str) -> str:
    return default_collection[:INDEX_COLLECTION_BASE_LENGTH]


def collection_name_for(
    knowledge_base_id: str, embedding_model_name: str, index_id: str = DEFAULT_INDEX_ID
) -> str:
    model_digest = embedding_model_digest(embedding_model_name)
    default_collection = f"{collection_name_prefix_for(knowledge_base_id)}_{model_digest}"
    if index_id == DEFAULT_INDEX_ID:
        return default_collection
    base = index_collections_prefix_for(default_collection)
    # A cut base loses part of the model digest, so the index digest then covers the whole name.
    # A base that is not cut keeps the digest it always had: existing collections keep their name.
    digest_source = index_id if base == default_collection else f"{default_collection}/{index_id}"
    return f"{base}_{short_digest(digest_source, INDEX_DIGEST_LENGTH)}"


def staging_collection_name_for(knowledge_base_id: str, collection: str) -> str:
    """Where a rebuild writes. Its length fits no index, so no listing of the indexes shows it."""
    digest = short_digest(collection, INDEX_DIGEST_LENGTH)
    return f"{collection_name_prefix_for(knowledge_base_id)}_{STAGING_MARK}{digest}"


def entity_graph_names_for(graph_id: str) -> EntityGraphNames:
    """Other prefixes than an index, so the listing of the indexes never shows them."""
    return EntityGraphNames(
        graph_id=graph_id,
        facts_collection=f"{ENTITY_FACTS_PREFIX}{graph_id}",
        names_collection=f"{ENTITY_NAMES_PREFIX}{graph_id}",
    )


# The cut can drop the index digest of a long vector name, so the digest covers the whole name too.
def lexical_collection_name_for(vector_collection: str, vector_store_connection_id: str) -> str:
    store_digest = short_digest(
        f"{vector_collection}@{vector_store_connection_id}", STORE_DIGEST_LENGTH
    )
    return f"{vector_collection[:LEXICAL_COLLECTION_BASE_LENGTH]}_{store_digest}"


# A vector collection name ends with a model or index digest; a lexical one with a store digest.
def has_store_digest(collection: str) -> bool:
    return len(collection.rsplit("_", 1)[-1]) == STORE_DIGEST_LENGTH


class CollectionNamer:
    def __init__(self, *, embedding_model_name: str, vector_store_connection_id: str) -> None:
        self._embedding_model_name = embedding_model_name
        self._vector_store_connection_id = vector_store_connection_id

    def collection_for(self, knowledge_base_id: str, index_id: str = DEFAULT_INDEX_ID) -> str:
        return collection_name_for(knowledge_base_id, self._embedding_model_name, index_id)

    def lexical_collection_for(
        self, knowledge_base_id: str, index_id: str = DEFAULT_INDEX_ID
    ) -> str:
        return lexical_collection_name_for(
            self.collection_for(knowledge_base_id, index_id), self._vector_store_connection_id
        )

    def staging_collection_for(self, knowledge_base_id: str, index_id: str) -> str:
        return staging_collection_name_for(
            knowledge_base_id, self.collection_for(knowledge_base_id, index_id)
        )

    def lexical_staging_collection_for(self, knowledge_base_id: str, index_id: str) -> str:
        return lexical_collection_name_for(
            self.staging_collection_for(knowledge_base_id, index_id),
            self._vector_store_connection_id,
        )

    def entity_graph_for(
        self, knowledge_base_id: str, index_id: str = DEFAULT_INDEX_ID
    ) -> EntityGraphNames:
        return entity_graph_names_for(
            short_digest(
                self.lexical_collection_for(knowledge_base_id, index_id), ENTITY_GRAPH_DIGEST_LENGTH
            )
        )

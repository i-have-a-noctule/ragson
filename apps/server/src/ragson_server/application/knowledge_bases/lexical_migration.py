from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.lexical_stores.schemas import LexicalCopyRequest
from ragson_sdk.vector_stores.naming import (
    COLLECTION_NAME_PREFIX,
    has_store_digest,
    lexical_collection_name_for,
)
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)


# Lexical collections once shared the name of their vector collection. Every one of them belonged
# to the active vector store, because a switch of that store rebuilt every index.
async def migrate_lexical_collections(
    lexical_store: LexicalStore, active_vector_store_connection_id: str
) -> tuple[str, ...]:
    unsuffixed_collections = tuple(
        collection
        for collection in await lexical_store.list_collections()
        if collection.startswith(COLLECTION_NAME_PREFIX) and not has_store_digest(collection)
    )
    for collection in unsuffixed_collections:
        await lexical_store.copy_collection(
            LexicalCopyRequest(
                source=collection,
                target=lexical_collection_name_for(collection, active_vector_store_connection_id),
            )
        )
        await lexical_store.delete_collection(collection)
    if unsuffixed_collections:
        logger.info(
            "lexical_collections_migrated",
            count=len(unsuffixed_collections),
            vector_store_connection_id=active_vector_store_connection_id,
        )
    return unsuffixed_collections

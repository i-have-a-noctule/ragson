from collections.abc import Sequence

from ragson_sdk.core.schemas import DEFAULT_INDEX_ID
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.lexical_stores.schemas import LexicalCopyRequest
from ragson_sdk.vector_stores.naming import (
    INDEX_DIGEST_LENGTH,
    collection_name_for,
    collection_name_prefix_for,
    index_collections_prefix_for,
    short_digest,
)
from ragson_sdk.vector_stores.schemas import CollectionCopyRequest, CollectionManifest
from ragson_server.application.indexes.stores import VectorStoreTarget
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)


def has_cut_index_names(knowledge_base_id: str) -> bool:
    """A long id cuts the model out of the names. A short one keeps every name it always had."""
    default_collection = collection_name_for(knowledge_base_id, embedding_model_name="")
    return index_collections_prefix_for(default_collection) != default_collection


def _cut_name_for(knowledge_base_id: str, manifest: CollectionManifest) -> str:
    """The name before the digest covered the model too. Several models could share it."""
    default_collection = collection_name_for(knowledge_base_id, manifest.embedding_model)
    index_digest = short_digest(manifest.index_id, INDEX_DIGEST_LENGTH)
    return f"{index_collections_prefix_for(default_collection)}_{index_digest}"


async def migrate_cut_collection_names(
    knowledge_base_ids: Sequence[str],
    targets: Sequence[VectorStoreTarget],
    lexical_store: LexicalStore,
) -> tuple[str, ...]:
    """Moves each index with a cut name and returns the old names. It makes no model call."""
    moved: list[str] = []
    for target in targets:
        collections = await target.store.list_collections()
        for knowledge_base_id in knowledge_base_ids:
            prefix = f"{collection_name_prefix_for(knowledge_base_id)}_"
            for collection in collections:
                if collection.startswith(prefix) and await _moved(
                    collection, knowledge_base_id, target, lexical_store
                ):
                    moved.append(collection)
    if moved:
        logger.info("cut_collection_names_migrated", collections=moved)
    return tuple(moved)


async def _moved(
    collection: str, knowledge_base_id: str, target: VectorStoreTarget, lexical_store: LexicalStore
) -> bool:
    manifest = await target.store.read_manifest(collection)
    if manifest is None or manifest.index_id == DEFAULT_INDEX_ID:
        return False
    name = collection_name_for(knowledge_base_id, manifest.embedding_model, manifest.index_id)
    if name == collection or collection != _cut_name_for(knowledge_base_id, manifest):
        return False
    # An index built again under the new name, before this move, is newer than the old copy.
    if await target.store.read_manifest(name) is None:
        await target.store.copy_collection(
            CollectionCopyRequest(source=collection, target=name, index_id=manifest.index_id)
        )
    old_lexical, new_lexical = map(target.lexical_collection_for, (collection, name))
    if await lexical_store.describe_collection(old_lexical) is not None:
        copied = await lexical_store.describe_collection(new_lexical)
        # A copy that a stop interrupted has some of its chunks and no manifest.
        is_copy_complete = copied is not None and copied.manifest is not None
        if not is_copy_complete:
            await lexical_store.copy_collection(
                LexicalCopyRequest(source=old_lexical, target=new_lexical)
            )
        await lexical_store.delete_collection(old_lexical)
    await target.store.delete_collection(collection)
    return True

from uuid import NAMESPACE_URL, uuid5

from pydantic import ValidationError

from ragson_sdk.core.logging import get_logger
from ragson_sdk.vector_stores.schemas import CollectionManifest

CATALOG_NAME = "rag_collection_catalog"
CATALOG_NAME_FIELD = "name"
CATALOG_MANIFEST_FIELD = "manifest_json"
CATALOG_DIMENSIONS_FIELD = "dimensions"

logger = get_logger(__name__)


def stable_point_id(name: str) -> str:
    return str(uuid5(NAMESPACE_URL, name))


def manifest_from_json(collection: str, raw_manifest: object) -> CollectionManifest | None:
    if not isinstance(raw_manifest, str) or not raw_manifest:
        return None
    try:
        return CollectionManifest.model_validate_json(raw_manifest)
    except ValidationError as error:
        logger.warning("collection_manifest_unreadable", collection=collection, error=str(error))
        return None

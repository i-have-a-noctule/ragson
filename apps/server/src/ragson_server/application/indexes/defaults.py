from collections.abc import Sequence
from datetime import UTC, datetime

from ragson_sdk.core.schemas import DEFAULT_INDEX_ID
from ragson_sdk.vector_stores.naming import collection_name_for, collection_name_prefix_for
from ragson_server.application.indexes.errors import DefaultIndexesDifferError
from ragson_server.application.indexes.schemas import (
    DefaultIndexCandidate,
    DefaultIndexLocation,
    DefaultIndexSearch,
)
from ragson_server.application.indexes.stores import VectorStoreTarget
from ragson_server.application.infrastructure.errors import InfrastructureError
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.infrastructure.app_database.base import AppDatabaseOpener
from ragson_server.infrastructure.app_database.errors import AppDatabaseError
from ragson_server.infrastructure.app_database.schemas import DefaultIndexRecord
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

RECORD_STORE_FAILURES = (AppDatabaseError, InfrastructureError)


def chosen_default_index(
    candidates: Sequence[DefaultIndexCandidate],
    *,
    recorded: DefaultIndexLocation | None,
    active_vector_store_connection_id: str | None,
    current_embedding_model: str | None,
) -> DefaultIndexCandidate | None:
    """The one default index of a knowledge base, among its `default` indexes in every store.

    The recorded one while it is ready, else the one of the current embedding model in the active
    store, else the most recently ingested ready one (which is also the only one when one is ready).
    """
    ready = [candidate for candidate in candidates if candidate.is_ready]
    current_location = (
        DefaultIndexLocation(
            vector_store_connection_id=active_vector_store_connection_id,
            embedding_model=current_embedding_model,
        )
        if active_vector_store_connection_id and current_embedding_model
        else None
    )
    for location in (recorded, current_location):
        for candidate in ready:
            if location is not None and location_of(candidate) == location:
                return candidate
    return max(ready, key=lambda candidate: candidate.last_ingested_at, default=None)


def location_of(candidate: DefaultIndexCandidate) -> DefaultIndexLocation:
    return DefaultIndexLocation(
        vector_store_connection_id=candidate.vector_store_connection_id,
        embedding_model=candidate.embedding_model,
    )


async def default_index_candidates(
    knowledge_base_id: str, target: VectorStoreTarget
) -> list[DefaultIndexCandidate]:
    knowledge_base_prefix = f"{collection_name_prefix_for(knowledge_base_id)}_"
    candidates: list[DefaultIndexCandidate] = []
    for collection in await target.store.list_collections():
        if not collection.startswith(knowledge_base_prefix):
            continue
        described = await target.store.describe_collection(collection)
        manifest = described.manifest if described else None
        # The prefix is cut to fit the name length, so only the exact name proves the owner.
        is_default_collection = (
            manifest is not None
            and manifest.index_id == DEFAULT_INDEX_ID
            and collection == collection_name_for(knowledge_base_id, manifest.embedding_model)
        )
        if manifest is None or not is_default_collection:
            continue
        candidates.append(
            DefaultIndexCandidate(
                vector_store_connection_id=target.connection_id,
                embedding_model=manifest.embedding_model,
                embedding_provider_type=manifest.embedding_provider_type,
                is_ready=not manifest.building,
                last_ingested_at=manifest.last_ingested_at,
            )
        )
    return candidates


class DefaultIndexes:
    """One default index per knowledge base, in any vector store and with any embedding model."""

    def __init__(self, *, open_app_database: AppDatabaseOpener) -> None:
        self._open_app_database = open_app_database

    async def chosen(
        self,
        knowledge_base_id: str,
        targets: Sequence[VectorStoreTarget],
        *,
        current_embedding_model: str | None,
    ) -> DefaultIndexCandidate | None:
        candidates = [
            candidate
            for target in targets
            for candidate in await default_index_candidates(knowledge_base_id, target)
        ]
        return chosen_default_index(
            candidates,
            recorded=await self._recorded(knowledge_base_id),
            active_vector_store_connection_id=next(
                (target.connection_id for target in targets if target.is_active), None
            ),
            current_embedding_model=current_embedding_model,
        )

    async def record(
        self, knowledge_base_id: str, vector_store_connection_id: str, embedding_model: str
    ) -> None:
        async with self._open_app_database() as app_database:
            await app_database.default_indexes.save(
                DefaultIndexRecord(
                    knowledge_base_id=knowledge_base_id,
                    vector_store_connection_id=vector_store_connection_id,
                    embedding_model=embedding_model,
                    updated_at=datetime.now(UTC),
                )
            )
        logger.info(
            "default_index_recorded",
            knowledge_base_id=knowledge_base_id,
            vector_store_connection_id=vector_store_connection_id,
            embedding_model=embedding_model,
        )

    # Without the record the resolution still finds a ready default, so a read never fails on it.
    async def _recorded(self, knowledge_base_id: str) -> DefaultIndexLocation | None:
        try:
            async with self._open_app_database() as app_database:
                record = await app_database.default_indexes.find(knowledge_base_id)
        except RECORD_STORE_FAILURES as error:
            logger.warning(
                "default_index_record_unavailable",
                knowledge_base_id=knowledge_base_id,
                error=str(error),
            )
            return None
        if record is None:
            return None
        return DefaultIndexLocation(
            vector_store_connection_id=record.vector_store_connection_id,
            embedding_model=record.embedding_model,
        )


async def default_index_search(
    knowledge_base_ids: Sequence[str],
    targets: Sequence[VectorStoreTarget],
    defaults: DefaultIndexes,
    resolver: ProviderSelectionResolver,
    *,
    current_embedding_model: str | None,
) -> DefaultIndexSearch | None:
    """The store and embedding that search the default indexes of the knowledge bases."""
    chosen_indexes = [
        chosen
        for knowledge_base_id in knowledge_base_ids
        if (
            chosen := await defaults.chosen(
                knowledge_base_id, targets, current_embedding_model=current_embedding_model
            )
        )
        is not None
    ]
    if not chosen_indexes:
        return None
    default_index = chosen_indexes[0]
    if any(location_of(chosen) != location_of(default_index) for chosen in chosen_indexes):
        raise DefaultIndexesDifferError(knowledge_base_ids=tuple(knowledge_base_ids))
    embeds_with_role_model = default_index.embedding_model == current_embedding_model
    return DefaultIndexSearch(
        vector_store_connection_id=default_index.vector_store_connection_id,
        embedding=None
        if embeds_with_role_model
        else await resolver.embedding_selection_for(
            default_index.embedding_model, default_index.embedding_provider_type
        ),
    )

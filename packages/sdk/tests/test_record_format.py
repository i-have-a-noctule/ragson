from datetime import UTC, datetime

from ragson_sdk.chunking.schemas import FixedSizeChunking
from ragson_sdk.chunks.schemas import ConceptFilter
from ragson_sdk.vector_stores.schemas import CollectionManifest


def manifest(record_format_version: int) -> CollectionManifest:
    return CollectionManifest(
        embedding_model="fake",
        embedding_provider_type="fake",
        embedding_dimensions=2,
        chunking=FixedSizeChunking(),
        last_ingested_at=datetime(2026, 12, 8, tzinfo=UTC),
        record_format_version=record_format_version,
    )


def test_an_index_before_root_folders_still_takes_the_other_filters():
    by_status = ConceptFilter(statuses=("stable",))
    by_folder = ConceptFilter(root_folders=("policies",))

    assert manifest(2).can_filter(by_status)
    assert not manifest(2).can_filter(by_folder)
    assert manifest(3).can_filter(by_folder)
    assert not manifest(1).can_filter(by_status)
    assert not manifest(2).has_current_record_format

from unittest.mock import AsyncMock, MagicMock

import pytest

from ragson_sdk.conversion.errors import DocumentParserUnavailableError
from ragson_sdk.ingestion.index_options import DocumentParserName, IndexOptions
from ragson_server.application.document_parses.resolution import DocumentParserResolver
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, build_harness, write_demo_bundle
from tests.test_api_e2e import make_client


def resolver_with(*views: object) -> DocumentParserResolver:
    connections = MagicMock()
    connections.list_connections = AsyncMock(return_value=views)
    factory = MagicMock()
    factory.document_parser = AsyncMock(return_value="remote parser")
    return DocumentParserResolver(
        connections=connections, factory=factory, text_layer=lambda: "text layer"
    )


async def test_the_text_layer_needs_no_connection():
    resolver = resolver_with()

    assert await resolver.unavailable_reason(DocumentParserName.TEXT_LAYER) is None
    converter = await resolver.converter_for(IndexOptions(parser=DocumentParserName.TEXT_LAYER))
    assert converter == "text layer"
    assert await resolver.resolved_options(IndexOptions()) == IndexOptions()


async def test_a_model_that_the_parser_does_not_have_is_refused():
    with pytest.raises(DocumentParserUnavailableError, match="has no model agentic"):
        await resolver_with().resolved_options(
            IndexOptions(parser=DocumentParserName.TEXT_LAYER, parser_model="agentic")
        )


def test_the_index_options_list_every_parser(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path, harness=build_harness(tmp_path))

    with client:
        parsers = client.get("/knowledge-bases/index-options").json()["parsers"]

    text_layer = next(parser for parser in parsers if parser["parser"] == "text_layer")
    assert text_layer["is_paid"] is False
    assert text_layer["unavailable_reason"] is None
    assert "csv" not in text_layer["formats"]

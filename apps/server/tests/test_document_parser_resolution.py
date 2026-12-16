from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from ragson_sdk.conversion.errors import DocumentParserUnavailableError
from ragson_sdk.ingestion.index_options import DocumentParserName, IndexOptions
from ragson_sdk.tracing.noop import NoopTracingRuntime
from ragson_server.application.document_parses.resolution import DocumentParserResolver
from ragson_server.application.providers.errors import (
    MissingProviderRoleError,
    ModelCannotReadImagesError,
)
from ragson_server.application.providers.role_schemas import ProviderRole
from ragson_server.composition import get_document_parser_resolver
from ragson_server.infrastructure.catalogs.schemas import ProviderType
from ragson_server.infrastructure.connections.schemas import ConnectionState
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, build_harness, write_demo_bundle
from tests.test_api_e2e import make_client

NO_LANGUAGE_MODEL = MissingProviderRoleError(role=ProviderRole.LLM)


def resolver_with(*views: object, roles: object = None) -> DocumentParserResolver:
    connections = MagicMock()
    connections.list_connections = AsyncMock(return_value=views)
    factory = MagicMock()
    factory.document_parser = AsyncMock(return_value="remote parser")
    return DocumentParserResolver(
        connections=connections,
        factory=factory,
        roles=roles or MagicMock(resolve_vision_llm=AsyncMock(side_effect=NO_LANGUAGE_MODEL)),
        pdf_pages=MagicMock(),
        text_layer=lambda: "text layer",
        tracing=NoopTracingRuntime(),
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


async def test_the_vision_parser_records_the_model_of_its_role():
    roles = MagicMock(resolve_vision_llm=AsyncMock(return_value=SimpleNamespace(model="gpt-v")))
    resolver = resolver_with(roles=roles)

    options = await resolver.resolved_options(IndexOptions(parser=DocumentParserName.VISION))

    assert options.parser_model == "gpt-v"
    assert await resolver.unavailable_reason(DocumentParserName.VISION) is None


@pytest.mark.parametrize(
    ("error", "reason"),
    [
        (NO_LANGUAGE_MODEL, "Choose a vision model in Models."),
        (ModelCannotReadImagesError(model="gpt-t"), "gpt-t cannot read images"),
    ],
)
async def test_the_vision_parser_says_why_it_can_not_read(error, reason):
    resolver = resolver_with(roles=MagicMock(resolve_vision_llm=AsyncMock(side_effect=error)))

    assert reason in str(await resolver.unavailable_reason(DocumentParserName.VISION))
    with pytest.raises(DocumentParserUnavailableError, match=reason):
        await resolver.resolved_options(IndexOptions(parser=DocumentParserName.VISION))


def unconnected_parsers() -> DocumentParserResolver:
    return resolver_with()


def connection(provider_type: ProviderType, state: ConnectionState) -> SimpleNamespace:
    return SimpleNamespace(
        connection_id=f"usr_{provider_type}",
        provider_type=provider_type,
        status=SimpleNamespace(state=state),
    )


async def test_the_first_connection_of_the_type_reads_with_the_default_engine():
    resolver = resolver_with(
        connection(ProviderType.OPENAI, ConnectionState.OK),
        connection(ProviderType.DOCLING, ConnectionState.UNVERIFIED),
    )
    options = IndexOptions(parser=DocumentParserName.DOCLING)

    assert await resolver.converter_for(options) == "remote parser"
    assert (await resolver.resolved_options(options)).parser_model == "rapidocr"
    resolver._factory.document_parser.assert_awaited_once_with("usr_docling", "rapidocr")


@pytest.mark.parametrize("views", [(), (connection(ProviderType.DOCLING, ConnectionState.LOCKED),)])
async def test_a_parser_without_a_usable_connection_names_the_models_screen(views):
    with pytest.raises(DocumentParserUnavailableError, match=r"Connect Docling in Models\."):
        await resolver_with(*views).resolved_options(
            IndexOptions(parser=DocumentParserName.DOCLING)
        )


async def test_a_build_with_a_parser_that_is_not_connected_answers_422(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, harness = make_client(tmp_path)
    client.app.dependency_overrides[get_document_parser_resolver] = unconnected_parsers  # pyright: ignore[reportAttributeAccessIssue]

    with client:
        refused = client.post(
            f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes",
            json={"chunking": {"chunker": "sentence"}, "options": {"parser": "docling"}},
        )

    assert refused.status_code == 422
    assert "in Models" in refused.json()["detail"]
    assert await harness.vector_store.list_collections() == ()


def test_the_index_options_list_every_parser(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path, harness=build_harness(tmp_path))

    with client:
        parsers = client.get("/knowledge-bases/index-options").json()["parsers"]

    text_layer = next(parser for parser in parsers if parser["parser"] == "text_layer")
    assert text_layer["is_paid"] is False
    assert text_layer["unavailable_reason"] is None
    assert "csv" not in text_layer["formats"]

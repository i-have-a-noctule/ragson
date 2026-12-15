from collections.abc import Awaitable, Callable
from typing import Final

from pydantic import JsonValue

from ragson_cli.api_client import RagsonApi
from ragson_cli.mcp.schemas.catalog import CatalogReport, CatalogSection


async def read_catalog(api: RagsonApi, sections: list[CatalogSection]) -> CatalogReport:
    found = {section: await SECTION_READERS[section](api) for section in dict.fromkeys(sections)}
    return CatalogReport.model_validate(found)


async def _architectures(api: RagsonApi) -> JsonValue:
    return await api.get("/rag/strategies/parameters")


async def _query_enrichment(api: RagsonApi) -> JsonValue:
    return await api.get("/rag/query-enrichment")


async def _index_options(api: RagsonApi) -> JsonValue:
    return {
        "options": await api.get("/knowledge-bases/index-options"),
        "chunkers": await api.get("/knowledge-bases/chunkers"),
        "file_handling": await api.get("/knowledge-bases/file-handling"),
        "organisers": await api.get("/knowledge-bases/organisers"),
    }


async def _evaluators(api: RagsonApi) -> JsonValue:
    return await api.get("/evaluators")


SECTION_READERS: Final[dict[CatalogSection, Callable[[RagsonApi], Awaitable[JsonValue]]]] = {
    "architectures": _architectures,
    "query_enrichment": _query_enrichment,
    "index_options": _index_options,
    "evaluators": _evaluators,
}

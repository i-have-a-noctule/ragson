from typing import Final, Literal

from pydantic import Field, JsonValue

from ragson_agent.mcp.schemas.common import ToolOutput

CatalogSection = Literal["architectures", "query_enrichment", "index_options"]
CATALOG_SECTIONS: Final[tuple[CatalogSection, ...]] = (
    "architectures",
    "query_enrichment",
    "index_options",
)


class CatalogReport(ToolOutput):
    architectures: JsonValue = Field(
        default=None,
        description="Each architecture, whether it is available, and its tunable parameters.",
    )
    query_enrichment: JsonValue = Field(
        default=None, description="The query enrichment techniques and their settings."
    )
    index_options: JsonValue = Field(
        default=None,
        description="The chunkers and their parameters, how each file type is read, and the "
        "organisers that sort uploaded documents.",
    )

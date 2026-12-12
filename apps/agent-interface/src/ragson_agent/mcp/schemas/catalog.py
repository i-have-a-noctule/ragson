from typing import Final, Literal

from pydantic import Field, JsonValue

from ragson_agent.mcp.schemas.common import ToolOutput

CatalogSection = Literal["architectures", "query_enrichment", "index_options", "evaluators"]
CATALOG_SECTIONS: Final[tuple[CatalogSection, ...]] = (
    "architectures",
    "query_enrichment",
    "index_options",
    "evaluators",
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
    evaluators: JsonValue = Field(
        default=None,
        description="The placeholders an evaluator instruction can hold, then every built-in "
        "and saved evaluator with its id, source, criteria and version.",
    )

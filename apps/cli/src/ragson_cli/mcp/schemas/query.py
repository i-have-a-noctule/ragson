from pydantic import Field, JsonValue

from ragson_cli.mcp.schemas.audit import AuditStageApi, AuditStageView
from ragson_cli.mcp.schemas.common import ToolOutput
from ragson_cli.mcp.schemas.experiments import PassageView, ResultView


class QueryResultView(ResultView):
    model: str
    enrichment: JsonValue = None
    audit: list[AuditStageApi] = Field(default_factory=list[AuditStageApi])


class QueryAnswer(ToolOutput):
    answer: str
    passages: list[PassageView]
    latency_ms: float
    stage_latency_ms: dict[str, float]
    cost_usd: float | None
    cost_is_estimated: bool = Field(
        default=False,
        description="True when a subscription covers the tokens, so cost_usd is their API price "
        "and the user did not pay it.",
    )
    model: str
    enrichment: JsonValue
    stages: list[AuditStageView]

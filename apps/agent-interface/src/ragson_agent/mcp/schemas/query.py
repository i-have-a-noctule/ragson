from pydantic import Field, JsonValue

from ragson_agent.mcp.schemas.audit import AuditStageApi, AuditStageView
from ragson_agent.mcp.schemas.common import ToolOutput
from ragson_agent.mcp.schemas.experiments import PassageView, ResultView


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
    model: str
    enrichment: JsonValue
    stages: list[AuditStageView]
